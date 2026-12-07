// Creates the git-ignored `src/credentials.ts` from the committed template, so
// a fresh clone type-checks and bundles. Never overwrites an existing file.
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'src');
const target = path.join(src, 'credentials.ts');

if (!fs.existsSync(target)) {
  fs.copyFileSync(path.join(src, 'credentials.example.ts'), target);
  console.log(
    'Created example/src/credentials.ts from credentials.example.ts. ' +
      'Fill in your app token and client secret to run the example.'
  );
}
