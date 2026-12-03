import {createServer} from 'node:http';
import worker from '../dist/server/index.js';
createServer(async (req, res) => {
  const method = req.method;
  const request = new Request(new URL(req.url,'http://127.0.0.1:4173'), {
    method, headers:req.headers, ...(method==='POST' ? {body:req,duplex:'half'} : {})
  });
  const reply = await worker.fetch(request, {LOCAL_DEMO:'1'});
  res.writeHead(reply.status, Object.fromEntries(reply.headers));
  res.end(Buffer.from(await reply.arrayBuffer()));
}).listen(4173,'127.0.0.1',()=>process.stdout.write('Local http://127.0.0.1:4173\n'));
