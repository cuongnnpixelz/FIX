import { writeFileSync, mkdirSync } from 'node:fs';
export async function connectMobile() {
  const tabs = await (await fetch('http://127.0.0.1:9225/json')).json();
  const tab = tabs.find(t => t.type === 'page');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  const pending = new Map(), errors = [];
  socket.addEventListener('message', event => {
    const reply = JSON.parse(event.data);
    if (reply.method === 'Runtime.exceptionThrown') errors.push(reply.params.exceptionDetails);
    if (reply.method === 'Log.entryAdded' && reply.params.entry.level === 'error') errors.push(reply.params.entry);
    pending.get(reply.id)?.(reply);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const key = ++id;
      const timer = setTimeout(() => { pending.delete(key); reject(new Error(`Timeout: ${method}`)); }, 60000);
      pending.set(key, reply => { clearTimeout(timer); pending.delete(key); reply.error ? reject(reply.error) : resolve(reply.result); });
      socket.send(JSON.stringify({ id: key, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function screenshot(name) {
    mkdirSync('artifacts/mobile', { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(`artifacts/mobile/${name}.png`, Buffer.from(data, 'base64'));
  }
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  return { send, evaluate, screenshot, errors, close: () => socket.close() };
}
if (process.argv[2] === 'inspect') {
  const c = await connectMobile();
  try {
    await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await c.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await c.send('Page.navigate', { url: 'http://127.0.0.1:3001/' });
    await new Promise(r => setTimeout(r, 10000));
    console.log(await c.evaluate(`(() => { const a=window.signStudio; return {loaded:!!a?.characterAvatar,renderer:a?.renderer.info,materials:a?.characterAvatar?.model.children.map(x=>x.name),width:innerWidth,errors:document.getElementById('notice')?.textContent}; })()`));
    await c.screenshot('before');
    console.log(JSON.stringify(c.errors));
  } finally { c.close(); }
}
