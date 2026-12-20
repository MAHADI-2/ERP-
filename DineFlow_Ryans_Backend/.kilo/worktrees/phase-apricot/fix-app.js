import fs from 'fs';

const p = 'fontend/vite/src/App.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// Find the StaffShell component and add admin role check
const staffShellLine = c.findIndex(l => l.includes('const StaffShell = ({ children }) =>'));
if (staffShellLine === -1) {
  console.log('StaffShell not found');
  process.exit(1);
}

// The useEffect for checking userInfo is at index staffShellLine + 3
const effectStart = staffShellLine + 2;
// Find the closing of the useEffect
let effectEnd = effectStart;
while (effectEnd < c.length && !c[effectEnd].includes('};')) {
  effectEnd++;
}
// Insert the role check after the useEffect block
const roleCheck = '    if (userInfo.role === "admin" || userInfo.role === "SUPER_ADMIN") { navigate("/admin", { replace: true }); return; }';
c.splice(effectEnd + 1, 0, roleCheck);

fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed App.jsx');
