import fs from 'fs';

const p = 'fontend/vite/src/componant/navbar.jsx';
let c = fs.readFileSync(p, 'utf8').split('\n');

// The current broken state is:
// 487: {adminItems.map((item) => ({
// 488:   const Icon = item.icon;
// 489:   return (
// 490-494: <Link attributes
// 495-496: <Icon /> and {item.label}
// 498:   </Link>
// 499:   );
// 500: });

// The correct structure is:
// {adminItems.map((item) => {
//   const Icon = item.icon;
//   return (
//     <Link ...>
//       <Icon />
//       {item.label}
//     </Link>
//   );
// })}
// </div> (next element)

// Replace from line 487 (index 486) to line 500 (index 499)
const correct = [
  '{adminItems.map((item) => {',
  '  const Icon = item.icon;',
  '  return (',
  '    <Link',
  '      key={item.key}',
  '      to={item.to}',
  '      onClick={() => setAccountMenuOpen(false)}',
  '      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"',
  '    >',
  '      <Icon className="w-4 h-4 text-emerald-600" />',
  '      {item.label}',
  '    </Link>',
  '  );',
  '});',
  '          </div>',
];

c.splice(486, 14, ...correct);
fs.writeFileSync(p, c.join('\n'), 'utf8');
console.log('Fixed!');
