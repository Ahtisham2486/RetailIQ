const configuredUri = process.env.RETAILIQ_TEST_MONGO_URI;

if (configuredUri) {
  const database = decodeURIComponent(new URL(configuredUri).pathname.slice(1));
  if (!database.endsWith('_test')) {
    throw new Error('RETAILIQ_TEST_MONGO_URI must target a database whose name ends with _test.');
  }
}

export const testDatabaseUri = configuredUri || null;
