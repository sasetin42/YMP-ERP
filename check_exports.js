const rw = require('react-window');
console.log('react-window keys:', Object.keys(rw));

const as = require('react-virtualized-auto-sizer');
console.log('react-virtualized-auto-sizer keys:', Object.keys(as));
console.log('react-virtualized-auto-sizer default:', as.default ? 'has default' : 'no default');
