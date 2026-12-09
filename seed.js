// Tạo lại 3 collection (products, customers, orders) + dữ liệu mẫu, trên database trong .env.
// Dùng cho MongoDB Atlas lần đầu, hoặc khi muốn reset dữ liệu. Chạy: npm run seed
// CẢNH BÁO: drop 3 collection trước khi tạo lại — chỉ chạy trên database bài tập.
const { MongoClient } = require('mongodb');
const { MONGO_URL, DB_NAME } = require('./server/config');
const { setupDb } = require('./server/data-sources/setup-db');
const { recreateCollections, fillSeed } = require('./du-lieu-mau');

async function main() {
  const host = MONGO_URL.replace(/\/\/[^@]*@/, '//***@');
  console.log(`Nối tới ${host}`);
  console.log(`Database: ${DB_NAME}`);

  const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 10000 });
  await client.connect();
  try {
    const db = client.db(DB_NAME);
    await recreateCollections(db, setupDb);
    await fillSeed(db);

    const counts = {};
    for (const name of ['products', 'customers', 'orders']) {
      counts[name] = await db.collection(name).countDocuments();
    }
    console.log('Xong. Số document:', counts);
    const sample = await db.collection('products').findOne({ name: 'Bìa hồ sơ' });
    console.log('Kiểm tra nhanh: product "Bìa hồ sơ"', sample ? 'có' : 'KHÔNG có', '| _id:', sample?._id?.toString());
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Seed thất bại:', err.message);
  if (err.message.includes('ENOTFOUND')) console.error('Không phân giải được host — kiểm tra DNS/VPN.');
  if (err.message.includes('Authentication failed')) console.error('Sai user/mật khẩu trong MONGO_URL — xem lại Database Access trên Atlas.');
  if (err.message.includes('whitelist') || err.message.includes('timed out')) console.error('IP chưa nằm trong Network Access của Atlas, hoặc mạng chặn port 27017.');
  process.exit(1);
});
