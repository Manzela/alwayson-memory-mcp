import assert from "node:assert/strict";
import test from "node:test";
import { runDoctor } from "../lib/doctor.mjs";
import { runVerify } from "../lib/verify.mjs";
import { probeMcpInitialize, validInitializeResponse } from "../lib/http-probe.mjs";

const message = {
  jsonrpc:"2.0", id:"alwayson-cli-probe",
  result:{ protocolVersion:"2025-11-25", serverInfo:{name:"example", version:"1.0"} }
};
test("Only a matching MCP initialize response counts as success", () => {
  const probe = {status:200, ok:true, json:message};
  assert.equal(validInitializeResponse(probe), true);
  for (const changes of [
    {id:123}, {error:{code:-32602}}, {result:{}}, {jsonrpc:"1.0"},
    {result:{...message.result, protocolVersion:"unknown"}},
    {result:{...message.result, serverInfo:{name:"",version:"1.0"}}}
  ]) {
    assert.equal(validInitializeResponse({...probe, json:{...message,...changes}}), false);
  }
});
test("Skip notifications and match a multiline server-sent event", async t => {
  t.mock.method(globalThis,"fetch",async (_url, init) => {
    assert.equal(JSON.parse(init.body).params.protocolVersion,"2025-11-25");
    const payload = JSON.stringify(message).replace(',"result"',',\r\ndata: "result"');
    return new Response(': ping\r\n\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\ndata: '+payload+'\r\n\r\n',
      {headers:{"Content-Type":"text/event-stream"}});
  });
  const probe = await probeMcpInitialize("https://example.invalid/mcp");
  assert.equal(validInitializeResponse(probe), true);
});

test("Finish at the matching response even when the server leaves its stream open", async t => {
  let cancelled = false;
  const encode = data => new TextEncoder().encode(data);
  t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(encode('data: {"id":"other"}\n\ndata: '));
      controller.enqueue(encode(JSON.stringify(message)+"\r\n"));
      controller.enqueue(encode("\r\n"));
    },
    cancel() { cancelled = true; }
  }), {headers:{"Content-Type":"text/event-stream"}}));
  assert.equal(validInitializeResponse(await probeMcpInitialize("https://example.invalid/mcp")),true);
  assert.equal(cancelled, true);
});

test("Doctor and verify check metadata, reject errors and keep bearer tokens off redirects", async t => {
  const origin = "https://example.invalid";
  const options = {url:origin + "/mcp", token:"fixture", json:true};
  let mode = "healthy";
  const sent = [];
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const path = new URL(url).pathname;
    sent.push({path, init});
    if (path === "/healthz") return mode === "healthy" ? Response.json({status:"ok"}) : new Response("unexpected");
    if (path.startsWith("/.well-known/")) {
      if (mode === "unauthorized") return new Response(null,{status:404});
      if (path.includes("protected-resource")) return Response.json({resource:options.url, authorization_servers:[origin]});
      return Response.json({authorization_endpoint:origin+"/login", token_endpoint:origin+"/token"});
    }
    if (mode === "redirect") return new Response(null, {status:302,headers:{location:origin+"/other"}});
    if (mode === "unauthorized") return new Response(null,{status:401});
    if (mode === "error") return Response.json({jsonrpc:"2.0",id:message.id,error:{code:-32602}});
    return Response.json(message);
  });
  assert.equal((await runDoctor(options)).exitCode,0);
  assert.equal((await runVerify(options)).exitCode,0);
  assert.equal((await runVerify({...options, healthOnly:true})).exitCode,0);
  mode = "error";
  assert.equal((await runVerify({...options, healthOnly:true})).exitCode,1);
  for (mode of ["error", "unauthorized", "redirect"]) {
    assert.equal((await runDoctor(options)).exitCode,1);
    assert.equal((await runVerify(options)).exitCode,1);
  }
  for (const {path,init} of sent) {
    if (path === "/mcp") {
      assert.equal(init.headers.Authorization,"Bearer fixture");
      assert.equal(init.redirect,"manual");
    } else {
      assert.notEqual(path,"/other");
      assert.equal(init.headers.Authorization,undefined);
    }
  }
});

test("Public Docs needs no sign-in, even when a key is configured", async t => {
  const options = {url:"https://always-on.cloud/docs/mcp", token:"fixture", json:true};
  t.mock.method(console, "log", () => {});
  const requests = [];
  t.mock.method(globalThis,"fetch", async (url, init) => {
    requests.push([url, init.headers.Authorization]);
    return Response.json(message);
  });
  assert.equal((await runDoctor(options)).exitCode,0);
  assert.equal((await runVerify(options)).exitCode,0);
  assert.deepEqual(requests,[[options.url,undefined],[options.url,undefined]]);
});
