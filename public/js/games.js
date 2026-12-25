import { esc, timeAgo } from './art.js';
import { icon } from './icons.js';

const TRIVIA_BANK = [
  {
    q: 'Which fragrant short-grain rice is traditionally used in Old Dhaka Chicken Polao & Tehari?',
    opts: ['Chinigura Rice', 'Arborio Rice', 'Jasmine Brown', 'Wild Black Rice'],
    ans: 0,
    fact: 'Chinigura is a prized aromatic Bangladeshi rice variety celebrated for festive polao and tehari!'
  },
  {
    q: 'What spiced yogurt drink is the classic companion to Bangladeshi Kacchi Biryani?',
    opts: ['Masala Chai', 'Mint Borhani', 'Kombucha', 'Cold Brew'],
    ans: 1,
    fact: 'Borhani blends yogurt, mint, roasted cumin, black salt & green chilli to aid digestion after rich Kacchi.'
  },
  {
    q: 'Which spice gives saffron biryani its signature golden-amber color and floral aroma?',
    opts: ['Star Anise', 'Zafran (Saffron)', 'Fenugreek', 'Sumac'],
    ans: 1,
    fact: 'Saffron threads are steeped in warm milk before being drizzled over dum-cooked biryani.'
  },
  {
    q: 'What does "Al Dente" literally mean in culinary terms?',
    opts: ['To the tooth (firm to bite)', 'Extra creamy', 'Slow roasted', 'Double fried'],
    ans: 0,
    fact: 'It describes pasta or rice cooked just enough to retain a pleasant slight firmness.'
  },
  {
    q: 'Which Dhaka street snack features crispy hollow shells filled with spiced chickpeas and tamarind water?',
    opts: ['Haleem', 'Fuchka', 'Bakarkhani', 'Chotpoti'],
    ans: 1,
    fact: 'Fuchka is Bangladesh’s beloved cousin of pani puri, packed with tangy tamarind & fiery chilli!'
  },
  {
    q: 'Which Bangladeshi chilli variety from Sylhet is famous worldwide for its citrusy heat?',
    opts: ['Jalapeno', 'Naga Morich', 'Poblano', 'Serrano'],
    ans: 1,
    fact: 'Naga Morich (Bhut Jolokia family) adds intense fruity aroma and fiery kick to curries and pickles.'
  },
  {
    q: 'Which famous flaky flatbread has been baked in Old Dhaka tandoors since the Mughal era?',
    opts: ['Focaccia', 'Bakarkhani', 'Tortilla', 'Injera'],
    ans: 1,
    fact: 'Bakarkhani pairs wonderfully with morning tea or spicy beef nihari.'
  },
  {
    q: 'What culinary technique cooks meat and rice together in a sealed pot over gentle heat?',
    opts: ['Blanching', 'Dum Pukht', 'Flambe', 'Sous-vide'],
    ans: 1,
    fact: 'Dum cooking traps aromatic steam inside the pot so meat becomes fall-off-the-bone tender.'
  }
];

const MEMORY_SYMBOLS = [
  { key: 'flame', label: 'Grill' },
  { key: 'soup', label: 'Broth' },
  { key: 'coffee', label: 'Tea' },
  { key: 'cake', label: 'Dessert' },
  { key: 'droplet', label: 'Drink' },
  { key: 'leaf', label: 'Herb' },
];

export function createGamesController({ getContext, apiPost, toast, onLeaderboardUpdated }) {
  let activeGame = 'trivia';

  // Trivia state
  let trivia = {
    started: false,
    finished: false,
    questions: [],
    idx: 0,
    score: 0,
    streak: 0,
    selected: null,
    playerName: '',
  };

  // Tic-tac-toe state
  let ttt = {
    mode: 'bot', // 'bot' | 'pass'
    board: Array(9).fill(null),
    turn: 'X',
    winner: null,
    winLine: [],
    xWins: 0,
    oWins: 0,
    draws: 0,
  };

  // Memory state
  let memory = {
    cards: [],
    flipped: [],
    matched: [],
    moves: 0,
    locked: false,
    won: false,
    startedAt: 0,
  };

  function initMemory() {
    const deck = [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS]
      .map((item, i) => ({ id: i, sym: item.key, label: item.label, sort: Math.random() }))
      .sort((a, b) => a.sort - b.sort);
    memory = {
      cards: deck,
      flipped: [],
      matched: [],
      moves: 0,
      locked: false,
      won: false,
      startedAt: Date.now(),
    };
  }
  initMemory();

  function startTrivia() {
    const shuffled = [...TRIVIA_BANK].sort(() => Math.random() - 0.5).slice(0, 5);
    trivia = {
      started: true,
      finished: false,
      questions: shuffled,
      idx: 0,
      score: 0,
      streak: 0,
      selected: null,
      playerName: trivia.playerName,
    };
  }

  function checkTttWinner(board) {
    const lines = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8],
      [0, 3, 6], [1, 4, 7], [2, 5, 8],
      [0, 4, 8], [2, 4, 6]
    ];
    for (const line of lines) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line };
      }
    }
    if (board.every(Boolean)) return { winner: 'DRAW', line: [] };
    return null;
  }

  function botMove(board) {
    // Win if possible, else block, else center, else random
    const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    for (const sym of ['O', 'X']) {
      for (const idx of empty) {
        const copy = [...board];
        copy[idx] = sym;
        if (checkTttWinner(copy)?.winner === sym) return idx;
      }
    }
    if (!board[4]) return 4;
    return empty[Math.floor(Math.random() * empty.length)];
  }

  async function submitScore(gameType, score, details) {
    const { restaurant, tableNumber } = getContext();
    const playerName = (trivia.playerName || `Table ${tableNumber} Squad`).trim();
    try {
      const res = await apiPost(
        `/api/restaurants/${restaurant.id}/tables/${tableNumber}/games/score`,
        { gameType, score, playerName, details }
      );
      if (res.leaderboard && onLeaderboardUpdated) {
        onLeaderboardUpdated(res.leaderboard);
      }
      toast(`+${score} pts added to Table ${tableNumber} leaderboard.`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  function render(leaderboard) {
    const { tableNumber } = getContext();
    const topScores = leaderboard?.topScores || [];
    const standings = leaderboard?.tableStandings || [];

    return `
      <div class="games-layout">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
            <div>
              <h2 style="margin:0;font-size:1.25rem;">${icon('gamepad', 20)} Table ${tableNumber} Fun Zone</h2>
              <p style="margin:2px 0 0;color:var(--text-muted);font-size:0.86rem;">Play solo or pass-and-play with your table while food is being prepared!</p>
            </div>
            <input id="game-player-name" class="form-control" style="max-width:190px;" placeholder="Team / Nickname" value="${esc(trivia.playerName)}" />
          </div>

          <div class="game-selector">
            <button class="tab-btn ${activeGame === 'trivia' ? 'active' : ''}" data-game-tab="trivia">${icon('helpCircle', 15)} Foodie Trivia</button>
            <button class="tab-btn ${activeGame === 'tictactoe' ? 'active' : ''}" data-game-tab="tictactoe">${icon('grid', 15)} Table Tic-Tac-Toe</button>
            <button class="tab-btn ${activeGame === 'memory' ? 'active' : ''}" data-game-tab="memory">${icon('award', 15)} Chef's Memory Match</button>
          </div>

          <div id="game-stage">
            ${activeGame === 'trivia' ? renderTrivia() : activeGame === 'tictactoe' ? renderTtt() : renderMemory()}
          </div>
        </div>

        <div class="card">
          <h3 style="margin:0 0 10px;">${icon('trophy', 18)} Restaurant Table Leaderboard</h3>
          <p style="margin:0 0 14px;color:var(--text-muted);font-size:0.84rem;">Compete with other tables in this restaurant in real time.</p>

          ${standings.length === 0 ? `<p style="color:var(--text-muted);">No table scores yet — be the first on the board!</p>` : `
            <div style="display:grid;gap:8px;margin-bottom:18px;">
              ${standings.map((s, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:${s.tableNumber === tableNumber ? 'var(--accent-soft)' : 'var(--surface-alt)'};border:1px solid ${s.tableNumber === tableNumber ? 'var(--accent)' : 'var(--border)'};">
                  <div>
                    <strong>#${idx + 1} Table ${s.tableNumber}</strong>
                    <span class="badge badge-neutral" style="margin-left:6px;">${s.gamesPlayed} games</span>
                  </div>
                  <strong style="color:var(--accent-dark);">${s.totalScore} pts</strong>
                </div>
              `).join('')}
            </div>
          `}

          <h4 style="margin:0 0 8px;">Recent High Scores</h4>
          <div style="display:grid;gap:6px;">
            ${topScores.slice(0, 6).map((sc) => `
              <div style="display:flex;justify-content:space-between;font-size:0.84rem;padding:6px 0;border-bottom:1px dashed var(--border);">
                <span><strong>${esc(sc.playerName)}</strong> (T${sc.tableNumber}) • ${esc(sc.gameType)}</span>
                <span style="font-weight:800;">${sc.score} <small style="color:var(--text-muted);font-weight:500;">(${timeAgo(sc.createdAt)})</small></span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderTrivia() {
    if (!trivia.started) {
      return `
        <div style="text-align:center;padding:24px 12px;">
          <div class="game-emblem">${icon('utensils', 34)}</div>
          <h3 style="margin:0 0 6px;">5-Question Culinary &amp; Dhaka Trivia</h3>
          <p style="margin:0 0 16px;color:var(--text-muted);">Score 150+ points per right answer plus streak bonuses!</p>
          <button class="btn btn-primary btn-lg" data-trivia-start>Start Trivia Round</button>
        </div>
      `;
    }
    if (trivia.finished) {
      return `
        <div style="text-align:center;padding:24px 12px;">
          <div class="game-emblem">${icon('trophy', 34)}</div>
          <h3 style="margin:0 0 6px;">Round Complete</h3>
          <p style="font-size:1.35rem;font-weight:900;color:var(--accent);margin:6px 0;">${trivia.score} Points</p>
          <button class="btn btn-primary" data-trivia-start>Play Another Round</button>
        </div>
      `;
    }

    const q = trivia.questions[trivia.idx];
    return `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span class="badge badge-accent">Question ${trivia.idx + 1} / ${trivia.questions.length}</span>
          <span class="badge badge-green">Score: ${trivia.score} - Streak: ${trivia.streak}</span>
        </div>
        <h3 style="margin:0 0 10px;font-size:1.08rem;">${esc(q.q)}</h3>
        <div class="trivia-options">
          ${q.opts.map((opt, i) => {
            let cls = '';
            if (trivia.selected !== null) {
              if (i === q.ans) cls = 'correct';
              else if (i === trivia.selected) cls = 'wrong';
            }
            return `<button class="trivia-opt ${cls}" data-trivia-opt="${i}" ${trivia.selected !== null ? 'disabled' : ''}>${esc(opt)}</button>`;
          }).join('')}
        </div>
        ${trivia.selected !== null ? `
          <div style="margin-top:14px;padding:12px;border-radius:12px;background:var(--bg-soft);">
            <p style="margin:0 0 10px;font-size:0.86rem;"><strong>Chef's Fact:</strong> ${esc(q.fact)}</p>
            <button class="btn btn-primary btn-sm" data-trivia-next>
              ${trivia.idx + 1 >= trivia.questions.length ? 'Finish & Submit Score' : 'Next Question →'}
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderTtt() {
    const statusText = ttt.winner === 'DRAW'
      ? "It's a Draw"
      : ttt.winner
      ? `Player ${ttt.winner} Wins`
      : `Turn: ${ttt.turn} ${ttt.mode === 'bot' && ttt.turn === 'O' ? '(Chef Bot)' : ''}`;

    return `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div style="display:flex;gap:6px;">
            <button class="btn btn-sm ${ttt.mode === 'bot' ? 'btn-primary' : 'btn-secondary'}" data-ttt-mode="bot">${icon('cpu', 14)} vs Chef Bot</button>
            <button class="btn btn-sm ${ttt.mode === 'pass' ? 'btn-primary' : 'btn-secondary'}" data-ttt-mode="pass">${icon('users', 14)} 2-Player Table Mode</button>
          </div>
          <span class="badge badge-neutral">X: ${ttt.xWins} | O: ${ttt.oWins} | Draws: ${ttt.draws}</span>
        </div>
        <p style="text-align:center;font-weight:800;margin:8px 0;">${esc(statusText)}</p>
        <div class="ttt-board">
          ${ttt.board.map((cell, i) => `
            <button class="ttt-cell ${ttt.winLine.includes(i) ? 'win' : ''} ${cell === 'X' ? 'cell-x' : cell === 'O' ? 'cell-o' : ''}" data-ttt-cell="${i}" ${cell || ttt.winner ? 'disabled' : ''}>
              ${cell === 'X' ? icon('x', 36) : cell === 'O' ? icon('circle', 34) : ''}
            </button>
          `).join('')}
        </div>
        <div style="text-align:center;">
          <button class="btn btn-secondary btn-sm" data-ttt-reset>New Match</button>
        </div>
      </div>
    `;
  }

  function renderMemory() {
    return `
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span class="badge badge-accent">Moves: ${memory.moves}</span>
          <span class="badge badge-green">Matched: ${memory.matched.length / 2} / ${MEMORY_SYMBOLS.length}</span>
          <button class="btn btn-secondary btn-sm" data-mem-reset>Shuffle New Game</button>
        </div>
        ${memory.won ? `
          <div style="text-align:center;padding:10px;background:var(--green-soft);border-radius:12px;margin-bottom:10px;">
            <strong>${icon('trophy', 15)} All dishes matched in ${memory.moves} moves.</strong>
          </div>
        ` : ''}
        <div class="memory-grid">
          ${memory.cards.map((c, idx) => {
            const isFlipped = memory.flipped.includes(idx) || memory.matched.includes(idx);
            const isMatched = memory.matched.includes(idx);
            return `
              <button class="memory-card ${isFlipped ? 'flipped' : ''} ${isMatched ? 'matched' : ''}" data-mem-card="${idx}" ${isFlipped || memory.locked ? 'disabled' : ''} aria-label="${isFlipped ? esc(c.label) : 'Hidden card'}">
                ${isFlipped ? `<span class="mem-face">${icon(c.sym, 26)}<small>${esc(c.label)}</small></span>` : icon('utensils', 24)}
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function bindEvents(container, rerender) {
    const nameInput = container.querySelector('#game-player-name');
    if (nameInput) {
      nameInput.addEventListener('input', (e) => {
        trivia.playerName = e.target.value;
      });
    }

    container.querySelectorAll('[data-game-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeGame = btn.dataset.gameTab;
        rerender();
      });
    });

    // Trivia events
    container.querySelector('[data-trivia-start]')?.addEventListener('click', () => {
      startTrivia();
      rerender();
    });

    container.querySelectorAll('[data-trivia-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (trivia.selected !== null) return;
        const choice = Number(btn.dataset.triviaOpt);
        trivia.selected = choice;
        const q = trivia.questions[trivia.idx];
        if (choice === q.ans) {
          trivia.streak += 1;
          trivia.score += 150 + (trivia.streak - 1) * 40;
        } else {
          trivia.streak = 0;
        }
        rerender();
      });
    });

    container.querySelector('[data-trivia-next]')?.addEventListener('click', async () => {
      if (trivia.idx + 1 >= trivia.questions.length) {
        trivia.finished = true;
        rerender();
        if (trivia.score > 0) {
          await submitScore('trivia', trivia.score, `${trivia.questions.length} Qs`);
        }
      } else {
        trivia.idx += 1;
        trivia.selected = null;
        rerender();
      }
    });

    // Tic-Tac-Toe events
    container.querySelectorAll('[data-ttt-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ttt.mode = btn.dataset.tttMode;
        ttt.board = Array(9).fill(null);
        ttt.turn = 'X';
        ttt.winner = null;
        ttt.winLine = [];
        rerender();
      });
    });

    container.querySelector('[data-ttt-reset]')?.addEventListener('click', () => {
      ttt.board = Array(9).fill(null);
      ttt.turn = 'X';
      ttt.winner = null;
      ttt.winLine = [];
      rerender();
    });

    container.querySelectorAll('[data-ttt-cell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.tttCell);
        if (ttt.board[idx] || ttt.winner) return;
        ttt.board[idx] = ttt.turn;
        let result = checkTttWinner(ttt.board);
        if (!result && ttt.mode === 'bot' && ttt.turn === 'X') {
          const bIdx = botMove(ttt.board);
          if (bIdx !== undefined) {
            ttt.board[bIdx] = 'O';
            result = checkTttWinner(ttt.board);
          }
        } else if (!result) {
          ttt.turn = ttt.turn === 'X' ? 'O' : 'X';
        }

        if (result) {
          ttt.winner = result.winner;
          ttt.winLine = result.line;
          if (result.winner === 'X') {
            ttt.xWins += 1;
            submitScore('tictactoe', 120, ttt.mode === 'bot' ? 'Beat Chef Bot' : 'Table Match Win');
          } else if (result.winner === 'O') {
            ttt.oWins += 1;
          } else {
            ttt.draws += 1;
          }
        }
        rerender();
      });
    });

    // Memory events
    container.querySelector('[data-mem-reset]')?.addEventListener('click', () => {
      initMemory();
      rerender();
    });

    container.querySelectorAll('[data-mem-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.memCard);
        if (memory.locked || memory.flipped.includes(idx) || memory.matched.includes(idx)) return;
        memory.flipped.push(idx);
        rerender();

        if (memory.flipped.length === 2) {
          memory.moves += 1;
          const [a, b] = memory.flipped;
          if (memory.cards[a].sym === memory.cards[b].sym) {
            memory.matched.push(a, b);
            memory.flipped = [];
            if (memory.matched.length === memory.cards.length) {
              memory.won = true;
              const score = Math.max(200, 900 - memory.moves * 35);
              submitScore('memory', score, `${memory.moves} moves`);
            }
            rerender();
          } else {
            memory.locked = true;
            setTimeout(() => {
              memory.flipped = [];
              memory.locked = false;
              rerender();
            }, 650);
          }
        }
      });
    });
  }

  return { render, bindEvents };
}
