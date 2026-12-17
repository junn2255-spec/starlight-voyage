(()=>{
 'use strict';
 const gate=window.GAME_START={started:window.parent!==window};
 window.addEventListener('game-ready',()=>{
  if(gate.started)return;
  gate.started=true;
  window.dispatchEvent(new Event('game-start'));
 },{once:true});
})();
