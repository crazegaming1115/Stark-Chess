// Exercise the same embedded single-threaded worker used by the iPhone app.
const assert = require('node:assert/strict');
const vm = require('node:vm');
global.window = global;
require('../Web/rules.js');
require('../Web/engine.js');
const game = new Chess();
for(const san of ['f3','e5','g4']) game.move(san);
const deadline = setTimeout(()=>{throw Error('Stockfish did not answer in time')}, 15000);
const realm = vm.createContext({atob, TextDecoder, TextEncoder, console, performance, setTimeout,
 clearTimeout, location:{href:'blob:file:///stockfish.js',hash:'',origin:'file://',pathname:'/stockfish.js'}, onmessage:null,
 importScripts(){throw Error('Worker tried to load an external file')},postMessage(line){
  if(line==='uciok')return send('isready');
  if(line==='readyok'){send('position fen '+game.fen());send('go depth 5')}
  if(line.startsWith('bestmove ')){
   const best=line.split(' ')[1];
   assert.equal(best,'d8h4');game.move(best);assert.ok(game.isCheckmate());
   console.log('Bundled Stockfish returned Qh4# and chess.js verified checkmate.');
   clearTimeout(deadline)
  }
 }});
realm.self=realm;
function send(data){setImmediate(()=>realm.onmessage({data}))}
vm.runInContext(global.StarkEngine,realm);
send('uci');
