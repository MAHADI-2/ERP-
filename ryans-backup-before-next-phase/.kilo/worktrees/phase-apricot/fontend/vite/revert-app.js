import fs from 'fs';

const p = 'fontend/vite/src/App.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Remove the admin role check from useEffect (lines 112-117)
// Keep only the !userInfo check
const newEffect = [
  '  useEffect(() => {',
  '    if (!userInfo) navigate(\"/staff/login\", { replace: true });',
  '  }, [userInfo, navigate]);',
].join('\n');

c.splice(111, 7, ...newEffect.split('\n'));
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Reverted admin redirect in App.jsx');