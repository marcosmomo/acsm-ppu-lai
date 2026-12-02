import test from 'node:test';

test('legacy MySQL pagination integration is retired; MongoDB integration tests cover the native service', {
  skip: 'The LAI persistence runtime no longer depends on or writes to MySQL.',
}, () => {});
