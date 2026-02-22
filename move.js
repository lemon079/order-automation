const fs = require('fs');
const path = require('path');

const base = 'apps/web/src/app/(root)';
const targetDir = path.join(base, 'org', '[orgId]');

fs.mkdirSync(targetDir, { recursive: true });

const itemsToMove = [
    'customers',
    'dashboard',
    'drafts',
    'drivers',
    'orders',
    'settings'
];

itemsToMove.forEach(item => {
    const src = path.join(base, item);
    const dest = path.join(targetDir, item);
    try {
        if (fs.existsSync(src)) {
            fs.renameSync(src, dest);
            console.log('Moved', item);
        }
    } catch (err) {
        console.error('Failed to move', item, err.message);
    }
});
