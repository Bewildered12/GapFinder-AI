import { spawnSync } from 'node:child_process';
import process from 'node:process';

const pytestArgs = ['-m', 'pytest', '-q', 'tests'];
const candidates = process.platform === 'win32'
  ? [['py', ['-3', ...pytestArgs]], ['python', pytestArgs]]
  : [['python3', pytestArgs], ['python', pytestArgs]];

for (const [command, args] of candidates) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.error?.code === 'ENOENT') continue;
  process.exit(result.status ?? 1);
}

console.error('Python with pytest was not found. Install the dev dependencies with:');
console.error('  pip install -r api/requirements-dev.txt');
process.exit(1);
