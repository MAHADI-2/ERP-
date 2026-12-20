import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Current state:
// Line 500 (index 499): });
// Line 501 (index 500): </div>

// We need to change line 500 from };) to });
// and insert } after it (to close JSX container)
// Then remove the extra </div> which is already covered by the JSX container

const corrected = [
  '});',
  '}',
  '          </div>',
];

c.splice(499, 2, ...corrected);
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed!');
