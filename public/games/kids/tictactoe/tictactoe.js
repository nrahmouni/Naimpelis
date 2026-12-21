const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const cellSize = 100;
let board = [
  ['', '', ''],
  ['', '', ''],
  ['', '', '']
];
let currentPlayer = 'X';

canvas.addEventListener('click', handleClick);

function handleClick(event) {
  const x = Math.floor(event.offsetX / cellSize);
  const y = Math.floor(event.offsetY / cellSize);

  if (board[y][x] === '') {
    board[y][x] = currentPlayer;
    currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
    draw();
    checkWinner();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const x = j * cellSize;
      const y = i * cellSize;
      ctx.strokeRect(x, y, cellSize, cellSize);

      if (board[i][j] !== '') {
        ctx.font = '80px Arial';
        ctx.fillText(board[i][j], x + 20, y + 80);
      }
    }
  }
}

function checkWinner() {
  const lines = [
    // Rows
    [board[0][0], board[0][1], board[0][2]],
    [board[1][0], board[1][1], board[1][2]],
    [board[2][0], board[2][1], board[2][2]],
    // Columns
    [board[0][0], board[1][0], board[2][0]],
    [board[0][1], board[1][1], board[2][1]],
    [board[0][2], board[1][2], board[2][2]],
    // Diagonals
    [board[0][0], board[1][1], board[2][2]],
    [board[0][2], board[1][1], board[2][0]]
  ];

  for (const line of lines) {
    if (line[0] !== '' && line[0] === line[1] && line[1] === line[2]) {
      document.getElementById('status').textContent=line[0]+' ¡gana!';
      resetGame();
      return;
    }
  }

  if (board.flat().every(cell => cell !== '')) {
    document.getElementById('status').textContent='¡Empate!';
    resetGame();
  }
}

function resetGame() {
  board = [
    ['', '', ''],
    ['', '', ''],
    ['', '', '']
  ];
  currentPlayer = 'X';
  draw();
}

draw();

let cursor=0;function mark(){draw();ctx.strokeStyle='#ffcf40';ctx.lineWidth=5;ctx.strokeRect(cursor%3*100+4,Math.floor(cursor/3)*100+4,92,92);ctx.strokeStyle='#000';ctx.lineWidth=1}document.addEventListener('keydown',e=>{let d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3}[e.key];if(d!==undefined){e.preventDefault();cursor=(cursor+d+9)%9;mark()}else if(e.key==='Enter'){e.preventDefault();handleClick({offsetX:cursor%3*100+50,offsetY:Math.floor(cursor/3)*100+50});mark()}});mark();