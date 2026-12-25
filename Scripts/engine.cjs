/* Fetch the pinned upstream binary and make a local, file:// compatible worker. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const temp = fs.mkdtempSync(path.join(os.tmpdir(),"stark-engine-"));
try {
  const source = process.argv[2] ? path.resolve(process.argv[2]) :
    path.join(temp,execFileSync("npm", ["pack","stockfish@18.0.0","--silent","--ignore-scripts"], {cwd:temp,encoding:"utf8"}).trim());
  const digest = crypto.createHash("sha256").update(fs.readFileSync(source)).digest("hex");
  if(digest !== "9db3d26f3212c0f1e81ce4acfb04d9f7fce7997b7e396f645e9cb2fa675fa07d") throw Error("Unexpected Stockfish archive");
  const base="package/src/stockfish-18-lite-single.";
  execFileSync("tar", ["-xzf",source,base+"js",base+"wasm"],{cwd:temp});
  const worker=fs.readFileSync(path.join(temp,base+"js"),"utf8")
    .replaceAll("r={locateFile:function","r={wasmBinary:self.binary,locateFile:function");
  const b64=fs.readFileSync(path.join(temp,base+"wasm")).toString('base64');
  const js='// Stockfish.js v18.0.0 lite single, GPL-3.0. Loader adapted to accept an embedded WebAssembly binary for local iOS use. See credits.txt.\nwindow.StarkEngine='+JSON.stringify('self.binary=Uint8Array.from(atob("'+b64+'"),c=>c.charCodeAt(0));\n'+worker)+';';
  fs.writeFileSync(path.join(__dirname,"../Web/engine.js"),js);
} finally { fs.rmSync(temp,{recursive:true,force:true}); }
