const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const basketWidth = 120;
const basketHeight = 20;
let basketX = (canvas.width - basketWidth) / 2;
let rightPressed = false;
let leftPressed = false;

const ballRadius = 10;
let ballX = Math.random() * (canvas.width - ballRadius * 2) + ballRadius;
let ballY = ballRadius;
let ballDY = 1.5;

let score = 0;
let gameOver = false; let missed=0;

document.addEventListener('keydown', keyDownHandler, false);
document.addEventListener('keyup', keyUpHandler, false);

function keyDownHandler(e) { if(gameOver && e.key==='Enter'){gameOver=false;missed=0;score=0;resetBall();draw();return;}
  if(e.key === 'Right' || e.key === 'ArrowRight') {
    rightPressed = true;
  } else if(e.key === 'Left' || e.key === 'ArrowLeft') {
    leftPressed = true;
  }
}

function keyUpHandler(e) {
  if(e.key === 'Right' || e.key === 'ArrowRight') {
    rightPressed = false;
  } else if(e.key === 'Left' || e.key === 'ArrowLeft') {
    leftPressed = false;
  }
}

function drawBasket() {
  ctx.beginPath();
  ctx.rect(basketX, canvas.height - basketHeight, basketWidth, basketHeight);
  ctx.fillStyle = '#0095DD';
  ctx.fill();
  ctx.closePath();
}

function drawBall() {
  ctx.beginPath();
  ctx.font='28px Arial';ctx.fillText('⭐',ballX-14,ballY+10);
  ctx.closePath();
}

function drawScore() {
  ctx.font = '16px Arial';
  ctx.fillStyle = '#0095DD';
  ctx.fillText('Estrellas: ' + score + ' · Vidas: '+(5-missed), 8, 20);
}

function detectCollision() {
  if(ballY + ballRadius > canvas.height - basketHeight &&
     ballX > basketX && ballX < basketX + basketWidth) {
    score++;
    resetBall();
  } else if(ballY + ballRadius > canvas.height) {
    missed++; resetBall(); if(missed>=5)gameOver=true;
  }
}

function resetBall() {
  ballX = Math.random() * (canvas.width - ballRadius * 2) + ballRadius;
  ballY = ballRadius;
}

function moveBasket() {
  if(rightPressed && basketX < canvas.width - basketWidth) {
    basketX += 7;
  } else if(leftPressed && basketX > 0) {
    basketX -= 7;
  }
}

function draw() {
  if(gameOver) {
    ctx.font = '24px Arial';
    ctx.fillStyle = '#0095DD';
    ctx.fillText('¡Bien hecho! Estrellas: ' + score, 50, canvas.height / 2);
    ctx.fillText('OK para volver a jugar',50,canvas.height/2+40);return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawBasket();
  drawBall();
  drawScore();
  detectCollision();
  moveBasket();

  ballY += ballDY;

  requestAnimationFrame(draw);
}

draw();
