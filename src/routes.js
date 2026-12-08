
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { pool } from './db.js';

const router = express.Router();

// Налаштування завантаження фотографій
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, process.env.UPLOAD_DIR || './uploads');
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Дозволено завантажувати лише зображення'));
    }
  }
});

// Перевірка правильності ID
function validId(id) {
  return /^\d+$/.test(id) && Number(id) > 0;
}

// Отримати всі речі
router.get('/items', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM items ORDER BY id'
    );

    res.status(200).json(result.rows.map(item => ({
      id: item.id,
      name: item.name,
      description: item.description,
      photoUrl: item.photo ? `/api/items/${item.id}/photo` : null,
      createdAt: item.created_at
    })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка сервера' });
  }
});

// Створити річ
router.post('/items', upload.single('photo'), async (req, res) => {
  try {
    const { name, description } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Назва обов’язкова' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Фотографія обов’язкова' });
    }

    const result = await pool.query(
      `INSERT INTO items (name, description, photo)
       VALUES ($1, $2, $3) RETURNING *`,
      [name.trim(), description || null, req.file.filename]
    );

    const item = result.rows[0];

    res.status(201).json({
      id: item.id,
      name: item.name,
      description: item.description,
      photoUrl: `/api/items/${item.id}/photo`,
      createdAt: item.created_at
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка створення речі' });
  }
});

// Отримати одну річ
router.get('/items/:id', async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({ error: 'Некоректний ID' });
    }

    const result = await pool.query(
      'SELECT * FROM items WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Річ не знайдена' });
    }

    const item = result.rows[0];

    res.status(200).json({
      id: item.id,
      name: item.name,
      description: item.description,
      photoUrl: item.photo ? `/api/items/${item.id}/photo` : null,
      createdAt: item.created_at
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка сервера' });
  }
});

// Змінити назву або опис
router.patch('/items/:id', async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({ error: 'Некоректний ID' });
    }

    const { name, description } = req.body;

    if (name === undefined && description === undefined) {
      return res.status(400).json({ error: 'Немає даних для зміни' });
    }

    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return res.status(400).json({ error: 'Некоректна назва' });
    }

    const current = await pool.query(
      'SELECT * FROM items WHERE id = $1',
      [req.params.id]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Річ не знайдена' });
    }

    const oldItem = current.rows[0];

    const result = await pool.query(
      `UPDATE items
       SET name = $1, description = $2
       WHERE id = $3 RETURNING *`,
      [
        name !== undefined ? name.trim() : oldItem.name,
        description !== undefined ? description : oldItem.description,
        req.params.id
      ]
    );

    const item = result.rows[0];

    res.status(200).json({
      id: item.id,
      name: item.name,
      description: item.description,
      photoUrl: item.photo ? `/api/items/${item.id}/photo` : null,
      createdAt: item.created_at
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка оновлення речі' });
  }
});

// Отримати фотографію
router.get('/items/:id/photo', async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({ error: 'Некоректний ID' });
    }

    const result = await pool.query(
      'SELECT photo FROM items WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0 || !result.rows[0].photo) {
      return res.status(404).json({ error: 'Фотографію не знайдено' });
    }

    const filePath = path.join(
      process.env.UPLOAD_DIR || './uploads',
      result.rows[0].photo
    );

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Файл не знайдено' });
    }

    res.sendFile(path.resolve(filePath));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка отримання фотографії' });
  }
});

// Замінити фотографію
router.put('/items/:id/photo', upload.single('photo'), async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({ error: 'Некоректний ID' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Фотографія обов’язкова' });
    }

    const current = await pool.query(
      'SELECT photo FROM items WHERE id = $1',
      [req.params.id]
    );

    if (current.rows.length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'Річ не знайдена' });
    }

    const oldPhoto = current.rows[0].photo;

    await pool.query(
      'UPDATE items SET photo = $1 WHERE id = $2',
      [req.file.filename, req.params.id]
    );

    if (oldPhoto) {
      const oldPath = path.join(
        process.env.UPLOAD_DIR || './uploads',
        oldPhoto
      );

      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    res.status(200).json({ message: 'Фотографію замінено успішно' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка заміни фотографії' });
  }
});

// Видалити річ
router.delete('/items/:id', async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      return res.status(400).json({ error: 'Некоректний ID' });
    }

    const result = await pool.query(
      'SELECT photo FROM items WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Річ не знайдена' });
    }

    const photo = result.rows[0].photo;

    await pool.query('DELETE FROM items WHERE id = $1', [req.params.id]);

    if (photo) {
      const filePath = path.join(
        process.env.UPLOAD_DIR || './uploads',
        photo
      );

      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    res.status(204).send();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Помилка видалення речі' });
  }
});

export default router;
