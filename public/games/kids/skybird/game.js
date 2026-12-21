const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const birdSize = 20;
const gravity = 0.18;
const lift = -5.5;
const pipeWidth = 50;
const pipeGap = 190;
const pipeSpeed = 1.5;

let birdY = canvas.height / 2;
let birdSpeed = 0;
let pipes = [];
let frame = 0;

let playing=false; document.addEventListener('keydown', e => {if(!['Enter','ArrowUp',' '].includes(e.key))return; e.preventDefault(); if(!playing){birdY=canvas.height/2;birdSpeed=0;pipes=[];frame=0;playing=true;}birdSpeed=lift;});

function drawBird() {
  ctx.fillStyle = 'yellow';
  ctx.font='26px Arial';ctx.fillText('🐥',45,birdY+20);
}

function drawPipe(pipe) {
  ctx.fillStyle = 'green';
  ctx.fillRect(pipe.x, 0, pipeWidth, pipe.height);
  ctx.fillRect(pipe.x, pipe.height + pipeGap, pipeWidth, canvas.height - pipe.height - pipeGap);
}

function updatePipes() {
  if (frame % 90 === 0) {
    const height = Math.random() * (canvas.height - pipeGap - 100) + 50;
    pipes.push({ x: canvas.width, height });
  }
  
  pipes = pipes.map(pipe => ({
    x: pipe.x - pipeSpeed,
    height: pipe.height
  })).filter(pipe => pipe.x + pipeWidth > 0);
}

function checkCollision() {
  if (birdY < 0 || birdY + birdSize > canvas.height) return true;
  
  return pipes.some(pipe => 
    50 < pipe.x + pipeWidth &&
    50 + birdSize > pipe.x &&
    (birdY < pipe.height || birdY + birdSize > pipe.height + pipeGap)
  );
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height); if(!playing){ctx.fillStyle='#173456';ctx.font='bold 20px Arial';ctx.textAlign='center';ctx.fillText('Pulsa OK para volar',160,230);return;}
  
  birdSpeed += gravity;
  birdY += birdSpeed;
  
  drawBird();
  
  updatePipes();
  pipes.forEach(drawPipe);
  
  if (checkCollision()) {
    playing=false;
  }

  frame++;
}

setInterval(draw, 1000 / 60);
