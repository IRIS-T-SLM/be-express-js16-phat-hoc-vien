const express = require('express');
const path = require('path');
const cors = require('./middlewares/cors');
const logRequest = require('./middlewares/log-request');
const { notFound, errorHandler } = require('./middlewares/error-handler');
const productRoutes = require('./routes/product-routes');
const orderRoutes = require('./routes/order-routes');
const reportRoutes = require('./routes/report-routes');

const app = express();

app.use(cors);
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { index: false }));

app.use(logRequest);

app.use('/products', productRoutes);
app.use('/orders', orderRoutes);
app.use('/reports', reportRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
