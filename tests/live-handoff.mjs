import {providers,routeStream} from "../lib/cloudRouter.ts"
import {prompt} from "../lib/generator.ts"
import {collect} from "../lib/stream.ts"
import {mergeProgram,readProgram,cleanAnswers} from "../lib/program.ts"
import assert from "node:assert/strict"
const routes=providers()
console.log("Available",routes.map(r=>r.name))
const signal=AbortSignal.timeout(90000)
const base='root = Sheet([project,hours])\nproject = Field("Project","text",true,"")\nhours = Field("Hours","number",true,"")'
const messages=prompt("Add a required text field named Supervisor to this form, keep both existing fields and their IDs. Return the entire updated form.",base)
const attempts=[]
let first=""
const stream=routeStream(routes.slice(0,2),messages,signal,async (url,init)=>{
 const payload=JSON.parse(init.body)
 const index=attempts.length
 const res=await fetch(url,init)
 attempts.push(res.status)
 if(index>0){
 assert.deepEqual(payload.messages.slice(0,messages.length),messages)
 assert.equal(payload.messages[messages.length].content,first)
 return res
 }
 if(!res.ok)return res
 const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
 let buffer=""
 while(!first){
 const {value,done}=await reader.read()
 if(done)throw Error("empty response")
 buffer+=value
 const lines=buffer.split("\n")
 buffer=lines.pop()
 for(const l of lines)if(l.startsWith("data:")&&!l.includes("[DONE]")){
 first+=JSON.parse(l.slice(5)).choices?.[0]?.delta?.content||""
 if(first)break
 }
 }
 await reader.cancel().catch(()=>{})
 return new Response("data: "+JSON.stringify({choices:[{delta:{content:first}}]})+"\n\n")
})
let chunks=0
const result=await collect(stream,signal,()=>chunks++,name=>console.log("attempt",name))
const code=mergeProgram(base,result.code,4,4)
const answers={project:"Sable",hours:"12"}
assert.deepEqual(cleanAnswers(code,answers),answers)
assert.ok(readProgram(code).some(b=>b.type==="Field"&&b.props.label==="Supervisor"))
assert.deepEqual(attempts,[200,200])
assert.ok(first)
console.log("Controlled disconnect after",first.length,"real characters. Both live HTTP",attempts,"chunks",chunks,"final",result.provider,"context, required IDs and answers preserved")
