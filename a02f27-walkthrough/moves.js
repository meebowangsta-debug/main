// Saved plan points have no elevation. Draw proposals at the source outlet's height.
const moveToggle = document.getElementById('showMoves');
const moveCount = document.getElementById('moveCount');
const proposals = new Map();
const savedRows=new Map();
const baseOutletCount=outlets.length;
const revisions = new Map();
const arrowBuffer = gl?.createBuffer();
let arrowVertices = 0;
function updateOutletMoves(index, rows) {
  revisions.set(index,(revisions.get(index)||0)+1);
  savedRows.set(index,rows.filter(row=>row.point));
  proposals.set(index,rows.filter(row=>row.point).map(row=>row.point));
  buildMoveScene();
  window.dispatchEvent(new Event("movesupdated"));
}
function buildMoveScene() {
  const mesh=[];
  let count=0;
  for(const [i,points] of proposals) {
    const [ox,oz,side,height]=outlets[i];
    for(const [tx,tz] of points) {
      count++;
      const ax=ox+({E:.045,W:-.045}[side]||0), az=oz+({S:.045,N:-.045}[side]||0);
      const length=Math.hypot(tx-ax,tz-az);
      if(length<.001)continue;
      const dx=(tx-ax)/length,dz=(tz-az)/length;
      const tip=Math.min(.20,length*.45);
      // Connect rings around the arrow axis to give the shaft and head thickness from every angle.
      function ring(distance,radius,n) {
        const angle=n*Math.PI/6,offset=radius*Math.cos(angle);
        return [ax+dx*distance-dz*offset,height+radius*Math.sin(angle),az+dz*distance+dx*offset];
      }
      function band(start,end,r1,r2) {
        for(let n=0;n<12;n++){
          const a=ring(start,r1,n),b=ring(start,r1,n+1),c=ring(end,r2,n),d=ring(end,r2,n+1);
          mesh.push(...a,...b,...c,...c,...b,...d);
        }
      }
      band(0,length-tip,.024,.024);
      band(length-tip,length-tip,.024,.084);
      band(length-tip,length,.084,0);
    }
  }
  arrowVertices=mesh.length/3;
  moveCount.textContent='('+count+')';
  if(gl){gl.bindBuffer(gl.ARRAY_BUFFER,arrowBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh),gl.DYNAMIC_DRAW)}
}
function drawMoveScene(){
  if(!moveToggle.checked||!arrowVertices)return;
  const a=gl.getAttribLocation(program,'a'),c=gl.getAttribLocation(program,'c');
  gl.bindBuffer(gl.ARRAY_BUFFER,arrowBuffer);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);
  gl.disableVertexAttribArray(c);gl.vertexAttrib3f(c,.78,.32,.09);
  gl.drawArrays(gl.TRIANGLES,0,arrowVertices);
  gl.bindBuffer(gl.ARRAY_BUFFER,sceneBuffers.a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0);
  gl.enableVertexAttribArray(c);
}
function drawMoveMap(context){
  if(!moveToggle.checked)return;
  context.save();context.strokeStyle=context.fillStyle='#ad501d';context.lineWidth=.10;
  for(const [i,points] of proposals){
    const [ox,oz]=outlets[i];
    for(const [tx,tz] of points){
      const angle=Math.atan2(tz-oz,tx-ox);
      context.beginPath();context.moveTo(ox,oz);context.lineTo(tx,tz);context.stroke();
      context.save();context.translate(tx,tz);context.rotate(angle);
      context.beginPath();context.moveTo(0,0);context.lineTo(-.32,.15);context.lineTo(-.32,-.15);context.fill();context.restore();
    }
  }
  context.restore();
}
function applyLayout(rows){
  if(rows.length<=outlets.length-baseOutletCount)return;
  for(const row of rows.slice(outlets.length-baseOutletCount)){
    const outlet=[...row.point,row.side,row.height];
    const index=outlets.push(outlet)-1;
    plate(outlet);addOutletSign(outlet,index);
  }
  if(gl)for(const [key,data] of [['a',pos],['c',colors]]){
    gl.bindBuffer(gl.ARRAY_BUFFER,sceneBuffers[key]);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
  }
  window.dispatchEvent(new Event('layoutupdated'));
}
let loadingMoves=false;
async function refreshMoves(){
  if(loadingMoves)return;
  loadingMoves=true;
  const previous=new Map(revisions);
  try {
    const [response,layout]=await Promise.all(['/api/reviews?moves=1','/api/reviews?layout=1'].map(url=>fetch(url,{cache:'no-store'})));
    if(!layout.ok)throw Error();
    applyLayout(await layout.json());
    if(!response.ok)throw Error();
    const groups=outlets.map(()=>[]);
    for(const row of await response.json())groups[row.outlet-1]?.push(row);
    groups.forEach((points,i)=>{if(previous.get(i)===revisions.get(i)){savedRows.set(i,points);proposals.set(i,points.map(row=>row.point))}});
    buildMoveScene();window.dispatchEvent(new Event('movesupdated'));
  } catch {moveCount.textContent='(載入失敗 · Reload)'}
  finally{loadingMoves=false}
}
refreshMoves();
window.addEventListener('focus',refreshMoves);
moveToggle.addEventListener('change',()=>{if(moveToggle.checked)refreshMoves()});
