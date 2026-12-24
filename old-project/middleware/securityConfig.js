module.exports = (db) => {
  return (req, res, next) => {
    db.query(
      "SELECT * FROM security_settings LIMIT 1",
      (err, rows) => {
        if (err || rows.length === 0) {
          req.security = {};
          return next();
        }

        req.security = rows[0];
        next();
      }
    );
  };
};
