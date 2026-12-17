const fs=require('fs'),http=require('http'),sharp=require('sharp'),QR=require('qrcode-terminal/vendor/QRCode'),crypto=require('crypto')
const {DOMAIN}=process.env
if(!DOMAIN || !/^[a-z0-9.-]+$/i.test(DOMAIN)) throw Error('Set DOMAIN to a hostname')
fs.mkdirSync('data',{recursive:true})
const config='data/settings.json'
if(!fs.existsSync(config)){
 const room=crypto.randomBytes(16).toString('hex')
 const key=crypto.randomBytes(24).toString('hex')
 fs.writeFileSync(config,JSON.stringify({room,key}),{flag:'wx',mode:0o600})
}
const {room:ROOM,key}=JSON.parse(fs.readFileSync(config))
const ADMIN_HASH=crypto.createHash('sha256').update(key).digest('hex')
const base='/'+ROOM+'/',url='https://'+DOMAIN+base
if(process.argv[2]==='link'){
 console.log('Ссылка для участников',url)
 process.exit(0)
}
if(process.argv[2]==='info'){
 console.log('Ссылка для участников',url)
 console.log('Пример с 50 шариками',url+'test50/')
 console.log('Для организатора',url+'#admin')
 console.log('Ключ удаления',key)
 process.exit(0)
}
const db=new (require('node:sqlite').DatabaseSync)('data/fir.db')
db.exec('CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, jpeg BLOB)')
if(!db.prepare('PRAGMA table_info(photos)').all().some(c=>c.name==='owner')) db.exec('ALTER TABLE photos ADD COLUMN owner TEXT')
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS unique_owner ON photos(owner)')
const cookieName='fir_'+ROOM
const ids=()=>db.prepare('SELECT id FROM photos ORDER BY rowid').all().map(x=>x.id)
function makeQR(url){
let qr=new QR(-1,0);qr.addData(url);qr.make()
let size=qr.modules.length+8,svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'"><rect width="100%" height="100%" fill="white"/>'
qr.modules.forEach((row,y)=>row.forEach((b,x)=>{if(b)svg+='<rect x="'+(x+4)+'" y="'+(y+4)+'" width="1" height="1"/>'}))

return svg+'</svg>'
}
const mainQR=makeQR(url),testQR=makeQR(url+'test50/')
const samples=require('./fir-samples.json').map(v=>Buffer.from(v,'base64'))
const examples=samples.map((_,i)=>'sample-'+i)
http.createServer(async(req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff')
function send(body='',type='text/plain',code=200){res.writeHead(code,{'Content-Type':type});res.end(body)}
if(!req.url.startsWith(base))return send('','text/plain',404)
let p=req.url.slice(base.length).split('?')[0]
try{
if(p.startsWith('test50/')){
 if(req.method!=='GET')return send('','text/plain',405)
 let part=p.slice(7)
 if(!part)return send(fs.readFileSync('fir.html'),'text/html; charset=utf-8')
 if(part==='qr')return send(testQR,'image/svg+xml')
 if(part==='tree.jpg')return send(fs.readFileSync('fir.jpg'),'image/jpeg')
 if(part==='list')return send(JSON.stringify(examples),'application/json')
 const i=examples.indexOf(part)
 if(i>=0)return send(samples[i],'image/jpeg')
 return send('','text/plain',404)
}
let token=(req.headers.cookie||'').split(/;\s*/).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)
if(!/^[a-f0-9]{64}$/.test(token||'')){
 token=null
 if(req.method==='GET'&&(!p||p==='list')){
  token=crypto.randomBytes(32).toString('hex')
  res.setHeader('Set-Cookie',cookieName+'='+token+'; Path='+base+'; Max-Age=15552000; HttpOnly; Secure; SameSite=Lax')
 }
}
const owner=token&&crypto.createHash('sha256').update(token).digest('hex')
const existing=()=>owner&&db.prepare('SELECT id FROM photos WHERE owner=?').get(owner)?.id
if(req.method==='GET'){
if(!p)return send(fs.readFileSync('fir.html'),'text/html; charset=utf-8')
if(p==='demo')return send(fs.readFileSync('fir-demo.html'),'text/html; charset=utf-8')
if(p==='tree.jpg')return send(fs.readFileSync('fir.jpg'),'image/jpeg')
if(p==='qr')return send(mainQR,'image/svg+xml')
if(p==='list'){
 res.setHeader('X-My-Ornament',existing()||'')
 return send(JSON.stringify(ids()),'application/json')
}
let photo=db.prepare('SELECT jpeg FROM photos WHERE id=?').get(p)
if(photo)return send(photo.jpeg,'image/jpeg')
}
if(req.method==='DELETE'&&crypto.createHash('sha256').update((req.headers.authorization||'').slice(7)).digest('hex')===ADMIN_HASH){
db.prepare('DELETE FROM photos WHERE id=?').run(p);return send('ok')}
if(req.method==='POST'&&p==='add'&&req.headers['content-type']==='image/jpeg'){
if(!owner)return send('cookies','text/plain',403)
if(existing())return send(existing(),'text/plain',409)
if(ids().length>=100)return send('full','text/plain',409)
let chunks=[],n=0
for await(const chunk of req){if((n+=chunk.length)>1500000)return send('','text/plain',413);chunks.push(chunk)}
let img=sharp(Buffer.concat(chunks),{limitInputPixels:1000000})
if((await img.metadata()).format!=='jpeg')throw Error()
let jpeg=await img.resize(640,640).jpeg({quality:92}).toBuffer(),id=crypto.randomUUID()
if(!owner)return send('cookies','text/plain',403)
if(existing())return send(existing(),'text/plain',409)
if(ids().length>=100)return send('full','text/plain',409)
db.prepare('INSERT INTO photos(id,jpeg,owner) VALUES (?,?,?)').run(id,jpeg,owner);return send(id)}
send('','text/plain',404)
}catch{send('','text/plain',400)}
}).listen(3088,DOMAIN?'0.0.0.0':'127.0.0.1')
