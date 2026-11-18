import {createServer} from 'node:http';
import handler from '../api/finanzas.js';

const server=createServer(async(req,res)=>{
  if(req.url?.split('?')[0]!=='/api/finanzas'){res.writeHead(404).end();return}
  let raw='';
  try{
    for await(const chunk of req){raw+=chunk;if(raw.length>4100000)throw new Error('La solicitud es demasiado grande.');}
    req.body=raw?JSON.parse(raw):{};
    res.status=code=>{res.statusCode=code;return res};
    res.json=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value))};
    await handler(req,res);
  }catch(error){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:{message:error instanceof Error?error.message:'Solicitud inválida.'}}))}
});
server.listen(8080,'0.0.0.0');
