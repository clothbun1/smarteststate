const test=require('node:test')
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const {execFileSync}=require('node:child_process')
const {readFileSync}=require('node:fs')

test('Worker initializes empty D1 and preserves existing data on cold start',async()=>{
 execFileSync(process.execPath,['cloudflare/build.mjs'])
 const db=new DatabaseSync(':memory:')
 const DB={
  prepare(sql){
   const stmt=()=>db.prepare(sql)
   return {all:()=>({results:stmt().all()}),first:()=>stmt().get(),run:()=>stmt().run()}
  },
  batch(stmts){return stmts.map(s=>s.run())}
 }
 const health=async n=>{
  const {default:worker}=await import('../dist/index.mjs?instance='+n)
  const res=await worker.fetch(new Request('https://example.org/health'),{DB})
  assert.equal(res.status,200)
 }
 await health(1)
 db.exec("INSERT INTO guest(id,name) VALUES('test','test player')")
 db.exec('DROP INDEX lobby')
 await health(2)
 assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='lobby'").get())
 db.exec(readFileSync('drizzle/0000_launch.sql','utf8'))
 await health(3)
 assert.equal(db.prepare('SELECT name FROM guest').get().name,'test player')
 db.close()
})
