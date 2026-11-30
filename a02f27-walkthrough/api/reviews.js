import { get, list, put } from '@vercel/blob';

const storage = { access: 'private', storeId: 'store_1qpPiiWNQP7wNotH' };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function validPoint(p) {
  if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) return false;
  const [x,z] = p;
  return [[1.45,7.48,2.45,8.45],[2.45,0,10.9,10],[.1,0,2.45,7.48],[10.9,4.5,12.6,8.58]]
    .some(([a,b,c,d]) => x >= a && x <= c && z >= b && z <= d);
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.query.layout === '1') {
    const path='reviews/v1/added-outlets.json';
    try {
      const file=await get(path,{...storage,useCache:false});
      const rows=file?await new Response(file.stream).json():[];
      if(req.method==='GET')return res.json(rows);
      if(req.method==='DELETE'){
        const id=req.body?.id;
        if(!uuid.test(id))return res.status(400).end();
        const row=rows.find(row=>row.id===id);
        if(!row)return res.status(404).end();
        if(!row.deleted){
          row.deleted=true;
          await put(path,JSON.stringify(rows),{...storage,contentType:'application/json',allowOverwrite:true,ifMatch:file.blob.etag});
        }
        return res.json(rows);
      }
      if(req.method!=='POST')return res.status(405).end();
      const {id,point,side,height}=req.body||{};
      if(!uuid.test(id)||!validPoint(point)||!['E','W','N','S'].includes(side)||
         !Number.isFinite(height)||height<.1||height>2.5)return res.status(400).end();
      if(rows.some(row=>row.id===id))return res.json(rows);
      if(rows.length>=72)return res.status(429).end();
      rows.push({id,point,side,height});
      await put(path,JSON.stringify(rows),{...storage,contentType:'application/json',
        allowOverwrite:!!file,...(file?{ifMatch:file.blob.etag}:{})});
      return res.json(rows);
    } catch(error){
      return res.status(/precondition|already exists/i.test(error.name+' '+error.message)?409:503).end();
    }
  }
  if (req.method === 'GET' && req.query.moves === '1') {
    try {
      const layout=await get('reviews/v1/added-outlets.json',{...storage,useCache:false});
      const added=layout?await new Response(layout.stream).json():[];
      const { blobs } = await list({ ...storage, prefix: 'reviews/v1/outlet-', limit: 100 });
      const groups = await Promise.all(blobs.map(async ({pathname}) => {
        const match = /^reviews\/v1\/outlet-(\d+)\.json$/.exec(pathname);
        if (!match || (Number(match[1])>27 && (!added[Number(match[1])-28] || added[Number(match[1])-28].deleted))) return [];
        const file = await get(pathname, {...storage, useCache:false});
        const rows = file ? await new Response(file.stream).json() : [];
        return rows.filter(row => validPoint(row.point)).map(row => ({outlet:Number(match[1]), point:row.point,id:row.id,note:row.note,confirmed:row.confirmed}));
      }));
      return res.json(groups.flat());
    } catch (error) {
      console.error('Load outlet moves',error.name);
      return res.status(503).end();
    }
  }
  const outlet = req.query.outlet;
  if (typeof outlet !== 'string' || !/^[1-9]\d?$/.test(outlet)) return res.status(400).end();
  const path = 'reviews/v1/outlet-' + outlet + '.json';
  if (!['GET','POST'].includes(req.method)) return res.status(405).end();
  try {
    if(Number(outlet)>27){
      const layout=await get('reviews/v1/added-outlets.json',{...storage,useCache:false});
      const row=layout && (await new Response(layout.stream).json())[Number(outlet)-28];
      if(!row||row.deleted)return res.status(404).end();
    }
    const current = await get(path,{...storage,useCache:false});
    const threads = current ? await new Response(current.stream).json() : [];
    if (req.method === 'GET') return res.json(threads);
    if (!req.headers['content-type']?.startsWith('application/json')) return res.status(415).end();
    const {id,type,parent,note='',point=null} = req.body || {};
    if (!uuid.test(id) || !['new','reply','confirm','delete'].includes(type) || typeof note !== 'string' ||
        note.length > 1200 || (point !== null && !validPoint(point)) ||
        (!['confirm','delete'].includes(type) && !note.trim() && !(type === 'new' && point))) return res.status(400).end();
    if (threads.some(t=>t.id===id || t.replies.some(r=>r.id===id))) return res.json(threads);
    const entry={id,note:note.trim(),time:new Date().toISOString()};
    if (type==='new') {
      if (threads.length>=150) return res.status(429).end();
      threads.push({...entry,point,confirmed:false,replies:[]});
    } else {
      const thread=threads.find(t=>t.id===parent);
      if (!thread) return type==='delete'?res.json(threads):res.status(404).end();
      if(type==='delete'){
        if(!thread.point)return res.status(400).end();
        threads.splice(threads.indexOf(thread),1);
      } else
      if (type==='confirm') thread.confirmed=true;
      else {
        if (thread.replies.length>=100) return res.status(429).end();
        thread.replies.push(entry);
      }
    }
    await put(path,JSON.stringify(threads),{...storage,contentType:'application/json',allowOverwrite:!!current,
      ...(current ? {ifMatch:current.blob.etag} : {})});
    return res.json(threads);
  } catch (err) {
    if (/precondition|already exists/i.test(err.name+' '+err.message)) return res.status(409).end();
    console.error('Review storage',err.name,err.message);
    return res.status(503).json({error:'Storage unavailable'});
  }
}
