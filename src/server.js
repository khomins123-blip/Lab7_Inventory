
import express from 'express';
import dotenv from 'dotenv';
import { Command } from 'commander';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './db.js';
import itemRoutes from './routes.js';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Налаштування командного рядка
const program = new Command();

program
  .requiredOption('--host <address>', 'Адреса сервера')
  .requiredOption('--port <number>', 'Порт сервера')
  .requiredOption('--photos <directory>', 'Директорія фотографій');

program.parse(process.argv);

const options = program.opts();

const HOST = options.host;
const PORT = Number(options.port);
const UPLOAD_DIR = path.resolve(options.photos);

// Перевірка порту
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error('Помилка: порт повинен бути числом від 1 до 65535');
  process.exit(1);
}

// Створення директорії фотографій
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Створення Express-застосунку
const app = express();

// Обробка даних запитів
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Підключення HTML-сторінок
app.use(express.static(path.join(__dirname, '../public')));

// Підключення маршрутів API
app.use('/api', itemRoutes);
// Завантаження OpenAPI-документації
const swaggerFile = fs.readFileSync(
  path.join(__dirname, '../docs/openapi.yaml'),
  'utf8'
);

const swaggerDocument = YAML.parse(swaggerFile);

// Підключення Swagger UI
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Відкриття форми реєстрації
app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/register.html'));
});

// Відкриття форми пошуку
app.get('/search', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/search.html'));
});

// Пошук речі за ID
app.post('/search', async (req, res) => {
  try {
    const id = req.body.id;
    const showPhoto = req.body.showPhoto === 'true';

    if (!/^\d+$/.test(id || '') || Number(id) < 1) {
      return res.status(400).send('Некоректний ID речі');
    }

    const result = await pool.query(
      'SELECT * FROM items WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).send('Річ не знайдена');
    }

    const item = result.rows[0];

    let photoLink = '';

    if (showPhoto && item.photo) {
      photoLink = `<p><a href="/api/items/${item.id}/photo">Переглянути фотографію</a></p>`;
    }

    res.status(200).send(`
      <!DOCTYPE html>
      <html lang="uk">
      <head>
        <meta charset="UTF-8">
        <title>Результат пошуку</title>
      </head>
      <body>
        <h1>Знайдена річ</h1>
        <p><strong>ID:</strong> ${item.id}</p>
        <p><strong>Назва:</strong> ${item.name}</p>
        <p><strong>Опис:</strong> ${item.description || 'Відсутній'}</p>
        ${photoLink}
        <a href="/search">Повернутися до пошуку</a>
      </body>
      </html>
    `);
  } catch (error) {
    console.error(error);
    res.status(500).send('Помилка пошуку речі');
  }
});

// Головна перевірка сервера і бази даних
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');

    res.status(200).json({
      status: 'ok',
      message: 'Сервер і база даних працюють'
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: 'Помилка підключення до бази даних'
    });
  }
});

// Запуск сервера
app.listen(PORT, HOST, () => {
  console.log(`Сервер запущено: http://${HOST}:${PORT}`);
  console.log('Перевірка автоматичного перезапуску Nodemon');
  console.log(`Директорія фотографій: ${UPLOAD_DIR}`);
});
