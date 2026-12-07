import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('production server serves built UI and authenticated API without Vite', async t => {
  const child = spawn(process.execPath, ['server/start.js'], { windowsHide:true,
    env:{...process.env, PORT:'0',HOST:'127.0.0.1',APP_USERNAME:'tester',APP_PASSWORD:'test-only',GEMINI_API_KEY:'',GOOGLE_API_KEY:''}, stdio:['ignore','pipe','pipe'] });
  t.after(()=>child.kill());
  const base = await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Server start timeout')),10000);
    child.once('exit',code=>{clearTimeout(timeout);reject(Error(`Server exited ${code}`));});
    child.stdout.on('data',data=>{const url=String(data).match(/http:\/\/\S+/)?.[0];if(url){clearTimeout(timeout);resolve(url);}});
  });
  assert.equal((await fetch(base+'/api/hybrid/status')).status,401);
  const headers={authorization:'Basic '+Buffer.from('tester:test-only').toString('base64')};
  const page=await fetch(base,{headers}); assert.equal(page.status,200); assert.match(await page.text(),/Sign Studio/);
  const status=await fetch(base+'/api/hybrid/status',{headers}); assert.equal(status.status,200);assert.equal((await status.json()).configured,false);
  assert.equal((await fetch(base+'/.env.local',{headers})).status,404);
});
