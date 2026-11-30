(() => {
  const el = id => document.getElementById(id);
  const dialog = el('review'), plan = el('plan'), select = el('outletChoice'), note = el('newNote');
  const words = {'Power outlet':'一般插座','Fridge · emergency':'冰箱緊急電源','Bidet seat':'免治馬桶','Vanity':'洗手台','Washer':'洗衣機','Water heater · emergency':'熱水器緊急電源','Oven':'烤箱','Range hood':'抽油煙機','Countertop':'檯面','Water purifier':'淨水器','Dishwasher':'洗碗機','Balcony':'陽台'};
  function syncChoices(){
    select.replaceChildren();
    outlets.forEach((o,i)=>{
      const name=o[4]||'Power outlet';
      const prefix=i>=baseOutletCount?'+ 新增 / New ':'';
      select.add(new Option(prefix+'#'+String(i+1).padStart(2,'0')+' · '+words[name]+' / '+name,i));
    });
    if(!outlets[active])load(0);
    select.value=active;
    overview();
  }
  let active=0, threads=[], pin=null, picking=false, busy=false, generation=0;
  let adding=false,newOutlet=null,savingOutlet=false;
  function overview(){
    const list=el('savedList');list.replaceChildren();
    let count=0;
    addedLayout.forEach((row,slot)=>{
      if(row.deleted)return;
      const i=baseOutletCount+slot,group=append(list,'div','','addedSuggestion');
      const b=append(group,'button','+ 新增插座 · New outlet #'+(i+1)+' · '+Math.round(row.height*100)+' cm');
      b.onclick=()=>{if(!busy&&!savingOutlet)load(i)};
      append(group,'button','刪除 · Delete #'+(i+1)).onclick=()=>deleteAddition(row,i);
      count++;
    });
    for(const [i,rows] of savedRows)for(const row of rows){
      const group=append(list,'div','','addedSuggestion');
      const b=append(group,'button','#'+(i+1)+' ↗ '+row.point.join(', ')+' m · '+(row.confirmed?'已確認 Confirmed':'待討論 Open')+(row.note?' · '+row.note:''));
      b.onclick=()=>{if(!busy&&!savingOutlet)load(i)};
      const remove=append(group,'button','刪除移位 · Delete move');
      remove.setAttribute('aria-label','刪除移位 · Delete move #'+(i+1)+' ↗ '+row.point.join(', '));
      remove.onclick=()=>{
        if(busy||savingOutlet)return;
        if(confirm('刪除插座 #'+(i+1)+' 的移位建議及其回覆？ · Delete this move to '+row.point.join(', ')+' m and its replies?'))submit({type:'delete',parent:row.id},i);
      };
      count++;
    }
    el('savedCount').textContent='('+count+')';
    if(!count)append(list,'p','尚無建議 · No saved suggestions.');
    draw();
  }
  window.addEventListener('movesupdated',overview);
  const drafts=new Map(), replyDrafts=new Map();
  const message = text => el('feedback').textContent=text;
  function svg(tag,attrs,parent=plan) {
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs)) n.setAttribute(key,value);
    parent.append(n);
    return n;
  }
  function draw() {
    plan.replaceChildren();
    const marker=svg('marker',{id:'arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:4,markerHeight:4,orient:'auto'});
    svg('path',{d:'M0 0 L10 5 L0 10Z',fill:'#a85524'},marker);
    floors.forEach(([a,b,c,d])=>svg('rect',{x:a,y:b,width:c-a,height:d-b,fill:'#fffdf7'}));
    walls.filter(w=>w[4]!=='door').forEach(([x1,y1,x2,y2,k])=>svg('line',{x1,y1,x2,y2,stroke:k==='window'?'#7fa9aa':'#6c786c','stroke-width':.09}));
    const [ox,oz]=outlets[active];
    for(const p of [...threads.map(t=>t.point).filter(Boolean),...(pin?[pin]:[])]) {
      svg('line',{x1:ox,y1:oz,x2:p[0],y2:p[1],stroke:'#a85524','stroke-width':.075,'marker-end':'url(#arrow)'});
      svg('circle',{cx:p[0],cy:p[1],r:.15,fill:'none',stroke:'#a85524','stroke-width':.045});
    }
    for(const [i,rows] of savedRows)if(i!==active)for(const row of rows){
      const [x1,y1]=outlets[i],[x2,y2]=row.point;
      svg('line',{x1,y1,x2,y2,stroke:'#a85524','stroke-width':.065,'marker-end':'url(#arrow)',opacity:.65});
    }
    if(newOutlet)svg('circle',{cx:newOutlet.point[0],cy:newOutlet.point[1],r:.17,fill:'#245c91',stroke:'white','stroke-width':.04});
    outlets.forEach(([cx,cy],i)=>svg('circle',{cx,cy,r:i===active?.15:.09,fill:i===active?'#a14213':'#29634f',stroke:'white','stroke-width':.025}));
    el('clearPin').hidden=!pin&&!picking;
    const moveMode=Boolean(pin||picking);
    el('saveMove').hidden=!moveMode;
    el('saveMove').disabled=!pin||picking||busy;
    el('saveNote').hidden=moveMode;
    document.querySelector('label[for="newNote"]').textContent=moveMode?'備註（選填） · Optional note':'留言 · Comment';
    el('mapHint').textContent=adding?'點選靠牆位置 · Tap beside a wall.':picking?'點選建議位置 · Tap the proposed location.':pin?'確認箭頭後按「儲存移位」 · Check the arrow, then choose Save move.':'點選圓點查看插座 · Tap a dot to review an outlet.';
  }
  function append(parent,tag,text,cls) {
    const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;
  }
  function render() {
    const host=el('threads');host.replaceChildren();
    if(!threads.length) append(host,'p','尚無留言 · No comments yet.');
    for(const t of [...threads].reverse()) {
      const card=append(host,'article','');
      append(card,'small',(t.confirmed?'已確認 · Confirmed':'待討論 · Open')+' · '+new Date(t.time).toLocaleString());
      if(t.point) append(card,'p','建議移位 · Move ↗ ('+t.point.join(', ')+' m)');
      if(t.note) append(card,'p',t.note);
      t.replies.forEach(r=>append(card,'p','↳ '+r.note,'reply'));
      const input=append(card,'textarea','');input.rows=1;input.maxLength=1200;input.placeholder='回覆 · Reply';input.setAttribute('aria-label',input.placeholder);
      input.value=replyDrafts.get(t.id)||'';input.oninput=()=>replyDrafts.set(t.id,input.value);
      append(card,'button','回覆 · Reply').onclick=()=>{if(input.value.trim()) submit({type:'reply',parent:t.id,note:input.value.trim()})};
      if(!t.confirmed) append(card,'button','確認 · Confirm').onclick=()=>submit({type:'confirm',parent:t.id});
    }
    draw();
  }
  const url=(index=active)=>'/api/reviews?outlet='+(index+1);
  async function load(index) {
    drafts.set(active,{note:note.value,pin});active=index;select.value=index;
    const saved=drafts.get(index);note.value=saved?.note||'';pin=saved?.pin||null;picking=false;
    const ticket=++generation;threads=[];el('threads').replaceChildren();draw();message('讀取中 · Loading…');
    try {
      const r=await fetch(url(),{cache:'no-store'});if(!r.ok)throw Error();
      const rows=await r.json();if(ticket!==generation)return;
      threads=rows;updateOutletMoves(active,threads);render();message('');
    } catch {if(ticket===generation)message('無法讀取留言 · Could not load. Reopen to retry.')}
  }
  function open(i) {refreshMoves();keys={};if(!dialog.open)dialog.showModal();load(i)}
  async function submit(data,index=active) {
    if(busy)return;
    const payload={...data,id:crypto.randomUUID()};
    busy=true;if(index===active)++generation;select.disabled=true;el('saveNote').disabled=true;el('saveMove').disabled=true;message('儲存中 · Saving…');
    try {
      let response;
      for(let i=0;i<3;i++) {
        response=await fetch(url(index),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        if(response.status!==409)break;
      }
      if(!response.ok)throw Error();
      const rows=await response.json();
      if(index===active)threads=rows;
      updateOutletMoves(index,rows);
      if(data.type==='new'){pin=null;note.value='';picking=false}
      if(data.type==='reply')replyDrafts.delete(data.parent);
      if(index===active)render();
      message(data.type==='delete'?'已刪除移位 · Move deleted.':'已儲存 · Saved');
    } catch {message('儲存未確認 · Save unconfirmed. Reopen to check before retrying.')}
    finally {busy=false;select.disabled=false;el('saveNote').disabled=false;draw()}
  }
  select.onchange=()=>load(+select.value);
  el('reviewOpen').onclick=()=>open(active);
  el('dismiss').onclick=()=>{if(!busy)dialog.close()};
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  el('pick').onclick=()=>{if(!busy){adding=false;picking=true;draw()}};
  el('clearPin').onclick=()=>{if(!busy){pin=null;picking=false;draw()}};
  el('saveMove').onclick=()=>{if(pin&&!picking)submit({type:'new',note:note.value.trim(),point:pin})};
  el('saveNote').onclick=()=>{if(note.value.trim())submit({type:'new',note:note.value.trim()});else message('請輸入留言 · Enter a comment.')};
  async function deleteAddition(row,i){
    if(savingOutlet||busy||!confirm('刪除新增插座 #'+(i+1)+' 及其相關建議？ · Remove this added outlet and its associated suggestions?'))return;
    savingOutlet=true;
    try{
      let response;
      for(let attempt=0;attempt<3;attempt++){
        response=await fetch('/api/reviews?layout=1',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:row.id})});
        if(response.status!==409)break;
      }
      if(!response.ok)throw Error();
      applyLayout(await response.json());
      message('已刪除新增插座 · Added outlet removed.');
    }catch{message('刪除失敗 · Could not remove outlet. Try again.')}
    finally{savingOutlet=false}
  }
  function resetAddition(){adding=false;newOutlet=null;el('saveNew').disabled=true;draw()}
  el('addPanel').ontoggle=()=>{if(!el('addPanel').open)resetAddition()};
  el('placeNew').onclick=()=>{if(savingOutlet)return;resetAddition();adding=true;picking=false;draw()};
  el('saveNew').onclick=async()=>{
    const height=el('addHeight').valueAsNumber/100;
    if(!newOutlet||savingOutlet||busy)return;
    if(!Number.isFinite(height)||height<.1||height>2.5){message('高度範圍 · Height must be 10–250 cm.');return}
    savingOutlet=true;el('saveNew').disabled=true;
    try{
      let r;
      for(let i=0;i<3;i++){
        r=await fetch('/api/reviews?layout=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...newOutlet,height})});
        if(r.status!==409)break;
      }
      if(!r.ok)throw Error();
      const rows=await r.json(),i=rows.findIndex(row=>row.id===newOutlet.id);
      applyLayout(rows);resetAddition();el('addPanel').open=false;await load(baseOutletCount+i);
      message('已儲存新插座 · New outlet saved.');
    }catch{message('無法儲存 · Could not save. Retry.');el('saveNew').disabled=false}
    finally{savingOutlet=false}
  };
  plan.onclick=e=>{
    if(busy||savingOutlet)return;
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(plan.getScreenCTM().inverse());
    if(adding){
      let closest=null,distance=.8;
      for(const [a,b,c,d,kind] of walls){
        if(kind!=='wall')continue;
        const vertical=a===c;
        const px=Math.max(Math.min(a,c),Math.min(Math.max(a,c),pt.x));
        const pz=Math.max(Math.min(b,d),Math.min(Math.max(b,d),pt.y));
        const dist=Math.hypot(px-pt.x,pz-pt.y);
        if(dist>=distance)continue;
        const sign=vertical?(pt.x>=px?1:-1):(pt.y>=pz?1:-1);
        const point=[px+(vertical?sign*.075:0),pz+(vertical?0:sign*.075)].map(n=>Math.round(n*1000)/1000);
        if(!floors.some(([l,t,r,b])=>point[0]>=l&&point[0]<=r&&point[1]>=t&&point[1]<=b))continue;
        closest={point,side:vertical?(sign>0?'E':'W'):(sign>0?'S':'N'),id:crypto.randomUUID()};distance=dist;
      }
      if(!closest){message('請點選實牆內側 · Tap closer to the room side of a solid wall.');return}
      newOutlet=closest;adding=false;el('saveNew').disabled=false;message('確認藍點位置，再儲存 · Check the blue dot, then save.');draw();return;
    }
    if(picking){
      const [px,pz]=[pt.x,pt.y].map(v=>Math.round(v*100)/100);
      if(!floors.some(([a,b,c,d])=>px>=a&&px<=c&&pz>=b&&pz<=d)){message('請點平面圖內 · Choose a point inside the plan.');return}
      pin=[px,pz];picking=false;message('');draw();
    } else {
      let nearest=-1,dist=.32;
      outlets.forEach(([a,b],i)=>{const d=Math.hypot(a-pt.x,b-pt.y);if(d<dist){nearest=i;dist=d}});
      if(nearest>=0)load(nearest);
    }
  };
  // Cast through the tapped pixel using the same lens and rotation as the walkthrough.
  let down;
  view.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]});
  view.addEventListener('pointerup',e=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
    const r=view.getBoundingClientRect(),u=(2*(e.clientX-r.left)/r.width-1)*r.width/r.height/1.45;
    const v=(1-2*(e.clientY-r.top)/r.height)/1.45;
    const forward=Math.cos(pitch)-v*Math.sin(pitch),dy=Math.sin(pitch)+v*Math.cos(pitch);
    const dx=u*Math.cos(yaw)+forward*Math.sin(yaw),dz=u*Math.sin(yaw)-forward*Math.cos(yaw);
    let hit=-1,best=Infinity;
    outlets.forEach(([a,b,side,h],i)=>{
      const nx=({E:1,W:-1})[side]||0,nz=({S:1,N:-1})[side]||0;
      const angle=dx*nx+dz*nz;if(angle>=-.001)return;
      const t=((a-x)*nx+(b-z)*nz+.035)/angle;
      if(t<=0||t>=best)return;
      const px=x+t*dx,pz=z+t*dz,py=1.56+t*dy;
      const blocked=walls.some(([ax,az,bx,bz,k])=>{
        if(k==='door')return false;
        const vertical=ax===bx, d=vertical?dx:dz;if(Math.abs(d)<.00001)return false;
        const q=(vertical?ax-x:az-z)/d;if(q<=0||q>=t-.10)return false;
        const at=vertical?z+q*dz:x+q*dx;
        return at>=Math.min(vertical?az:ax,vertical?bz:bx)&&at<=Math.max(vertical?az:ax,vertical?bz:bx);
      });
      const offset=[8,13,24].includes(i)?.17:0;
      if(!blocked&&Math.abs((px-a)*nz-(pz-b)*nx)<.30&&py>h-.11&&py<h+.30+offset){hit=i;best=t}
    });
    if(hit>=0)open(hit);
  });
  syncChoices();window.addEventListener('layoutupdated',syncChoices);
})();
