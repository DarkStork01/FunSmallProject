const { error } = require('console');
const express = require('express');
const path = require('path');
const escapeHTML = require("escape-html");
const session = require("express-session");
// const securityConfig = require("./middleware/securityConfig");
const bcrypt = require('bcrypt');


//Create the Express App
const app = express();
const PORT = 3000;

const { authenticateToken } = require("./middleware/authMiddleware");

const jwt = require('jsonwebtoken');
const cookieParser = require("cookie-parser")
require("dotenv").config();


const rateLimit = require("express-rate-limit");
// Limit users to 5 signups per 15 minutes per IP
const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 signup attempts per windowMs
  message: "Too many signup attempts from this IP, please try again later.",
  headers: true, // Send rate limit info in headers
});


const mysql = require('mysql2');
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'password',
    database: 'myappdb'

});



const fs = require("fs");
const https = require("https");

const options = {
  key: fs.readFileSync(path.join(__dirname, "config", "server.key")),
  cert: fs.readFileSync(path.join(__dirname, "config", "server.cert"))
};

require("dotenv").config();

global.security = {
  password_hashing: true,
  encryption: true,
  captcha: true
};



const axios = require("axios"); 

const crypto = require('crypto');

// Encryption key (store this securely in environment variables)
const encryptionKey = process.env.ENCRYPTION_KEY || 'your-encryption-key-32-bytes-long'; // Must be 32 bytes for AES-256
const algorithm = 'aes-256-cbc';

// 12 12 12 12 12 12 12 12 12 12  21


function isEncrypted(value) {
  return typeof value === "string" && value.includes(":");
}
//function to check if the user is an admin
function adminOnly(req, res, next) {
  if (req.user.role !== "admin") {
      return res.status(403).send("Access denied. Admins only.");
  }
  next();
}


// Function to encrypt data
function encrypt(text) {
  const iv = crypto.randomBytes(16); // Generate a random initialization vector
  const cipher = crypto.createCipheriv(algorithm, Buffer.from(encryptionKey), iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`; // Return IV and encrypted data
}

// Function to decrypt data
function decrypt(text) {
  if (!text || !text.includes(':')) return text;
  
  try {
    const [ivHex, encryptedData] = text.split(':');
    
    // Validate IV and encrypted data format
    if (!ivHex || !encryptedData) {
      return text;
    }

    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv(algorithm, encryptionKey, iv);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (error) {
    // Silent error handling - just return original text
    // Only log if it's not the common IV or decrypt errors
    if (!error.code?.includes('ERR_CRYPTO_INVALID_IV') && 
        !error.code?.includes('ERR_OSSL_BAD_DECRYPT')) {
      console.error('Unexpected decryption error:', error);
    }
    return text;
  }
}

// Optional: Add a debug version of decrypt for development
function decryptWithLogging(text) {
  if (process.env.NODE_ENV === 'development') {
    console.log('Attempting to decrypt:', text);
  }
  return decrypt(text);
}


app.set('view engine', 'ejs');
app.set('views',path.join(__dirname, 'views'));

//Create our middleware
app.use(express.json());
app.use(express.urlencoded({extended: true}));

app.use(
  session({
    secret: process.env.SESSION_SECRET || "supersecretkey",
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } 
  })
);

app.use(express.static(path.join(__dirname, 'public')));

function sanitizeInput(str) {
  if (!str) return ""; // Return an empty string if `str` is undefined or null
  return escapeHTML(str.trim());
}


function logEvent(type, description) {
  // Format the current time as "YYYY-MM-DD HH:MM:SS" for MySQL
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  // Encrypt sensitive log fields
  const encryptedType = encrypt(type);
  const encryptedDescription = encrypt(description);

  const insertLogQuery =
    'INSERT INTO logs (type, description, time) VALUES (?, ?, ?)';

  db.query(
    insertLogQuery,
    [encryptedType, encryptedDescription, now],
    (err) => {
      if (err) {
        console.error('Error logging event:', err);
      }
    }
  );
}

function generatePremiumToken() {
  const user = {
    username: "premiumUser", // Change to an actual username from your database
    role: "premium"
  };

  const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: "1h" });
}

generatePremiumToken();

app.use(cookieParser()); // Enable cookie parsing middleware
// Function to generate JWT token
function generateToken(user) {
  return jwt.sign({ username: user.username, role: user.role }, process.env.JWT_SECRET, {
  expiresIn: process.env.JWT_EXPIRES_IN, // Token expires in 1 hour
  });
};



//Database/Storage
const users = [];

db.connect((err) =>{
    if(err){
        console.error('Database connection failed' + err.stack);
        return;
    }
    console.log('Connected to my Database! ')
});


//Getting Data from signup method 2
// const bcrypt = require("bcrypt"); // Import bcrypt for hashing

app.post("/signup", async (req, res) => {
  const { email, username, password } = req.body;

  try {
      let finalEmail = security.encryption ? encrypt(email) : email;
      let finalUsername = security.encryption ? encrypt(username) : username;
      let finalPassword = security.password_hashing
        ? await bcrypt.hash(password, 10)
        : password;

      let finalRole = security.encryption ? encrypt("free") : "free";


    db.query(
      "INSERT INTO users (email, username, password, role) VALUES (?, ?, ?, ?)",
      [finalEmail, finalUsername, finalPassword, finalRole],
      (err) => {
        if (err) {
          console.error(err);
          return res.render("signup", { error: "Signup failed" });
        }

        logEvent("Signup", `User created: ${username}`);
        res.redirect("/login");
      }
    );
  } catch (err) {
    console.error(err);
    res.render("signup", { error: "Server error" });
  }
});


// 123 123


app.get('/login', (req, res) => {
  // Render the login page with empty error and message
  res.render('login', { error: null, message: null });
});

app.post('/login', async (req, res) => {
  try {
    const { username, email, password, 'g-recaptcha-response': recaptchaToken } = req.body;
      security.password_hashing =
        typeof req.body.password_hashing !== "undefined"
          ? !!req.body.password_hashing
          : security.password_hashing;

      security.captcha = 
        typeof req.body.captcha !== "undefined"
          ? !!req.body.captcha
          : security.captcha;

      security.encryption =
        typeof req.body.sql_protection !== "undefined"
          ? !!req.body.sql_protection
          : security.encryption;

    /* ================= CAPTCHA (OPTIONAL) ================= */
    if (security.captcha) {
      if (!recaptchaToken) {
        return res.render("login", { error: "Please complete CAPTCHA." });
      }

      try {
        const captcha = await axios.post(
          "https://www.google.com/recaptcha/api/siteverify",
          null,
          {
            params: {
              secret: process.env.RECAPTCHA_SECRET_KEY,
              response: recaptchaToken
            }
          }
        );

        if (!captcha.data.success) {
          return res.render("login", { error: "CAPTCHA verification failed." });
        }
      } catch (err) {
        console.error("CAPTCHA error:", err);
        return res.render("login", { error: "CAPTCHA error." });
      }
    }

    /* ================= INPUT ================= */
    const identifier = sanitizeInput(username || email || "");
    const sanitizedPassword = sanitizeInput(password || "");

    /* ================= FIND USER ================= */
    db.query("SELECT * FROM users", async (err, results) => {
      if (err) {
        console.error("DB error:", err);
        return res.render("login", { error: "Database error." });
      }

      let user = null;

      for (const result of results) {
        const dbUsername = security.encryption ? decrypt(result.username) : result.username;
        const dbEmail = security.encryption ? decrypt(result.email) : result.email;

        if (dbUsername === identifier || dbEmail === identifier) {
          user = result;
          break;
        }
      }

      if (!user) {
        return res.render("login", { error: "Invalid credentials." });
      }

      /* ================= PASSWORD CHECK ================= */
      let passwordValid;

      if (security.password_hashing) {
        passwordValid = await bcrypt.compare(sanitizedPassword, user.password);
      } else {
        passwordValid = sanitizedPassword === user.password;
      }

      if (!passwordValid) {
        return res.render("login", { error: "Invalid credentials." });
      }

      /* ================= LOGIN SUCCESS ================= */
      const decryptedUser = {
        username: security.encryption ? decrypt(user.username) : user.username,
        role: security.encryption ? decrypt(user.role) : user.role
      };

      const token = generateToken(decryptedUser);

      res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        maxAge: 3600000
      });

      req.session.userId = user.id;

      logEvent("Login", `User logged in: ${decryptedUser.username}`);

      if (decryptedUser.role === "admin") {
        return res.redirect("/admin");
      }

      return res.redirect("/dashboard");
    });

  } catch (error) {
    console.error("Login error:", error);
    return res.render("login", { error: "An error occurred during login." });
  }
});



app.post("/admin/security", (req, res) => {
  security.password_hashing = !!req.body.password_hashing;
  security.captcha = !!req.body.captcha;
  security.encryption = !!req.body.sql_protection;

  logEvent("Security", `Security updated: ${JSON.stringify(security)}`);
  res.redirect("/admin/security");
});


app.get("/admin/security", (req, res) => {
  // if (req.user.role === 'free' || req.user.role === 'premium') {
  //   return res.redirect('/dashboard');
  // }
  res.render("admin-security", {
    security: security
  });
});

app.get("/admin/download-users", authenticateToken, adminOnly, (req, res) => {
  const query = "SELECT id, username, email, role, created_at FROM users";

  db.query(query, (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).send("Download failed");
    }

    let csv = "ID,Username,Email,Role,Created At\n";

    results.forEach(user => {
      const username = isEncrypted(user.username) ? decrypt(user.username) : user.username;
      const email = isEncrypted(user.email) ? decrypt(user.email) : user.email;
      const role = isEncrypted(user.role) ? decrypt(user.role) : user.role;

      csv += `${user.id},"${username}","${email}","${role}",${user.created_at}\n`;
    });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=users_decrypted.csv");
    res.send(csv);
  });
});


app.get("/admin/download-logs", authenticateToken, adminOnly, (req, res) => {
  const query = "SELECT id, type, description, time FROM logs ORDER BY time DESC";

  db.query(query, (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).send("Download failed");
    }

    let csv = "ID,Type,Description,Time\n";

    results.forEach(log => {
      const type = isEncrypted(log.type) ? decrypt(log.type) : log.type;
      const description = isEncrypted(log.description) ? decrypt(log.description) : log.description;

      csv += `${log.id},"${type}","${description}",${log.time}\n`;
    });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=logs_decrypted.csv");
    res.send(csv);
  });
});



// GET: Show Edit Form
app.get("/admin/edit/:id", authenticateToken, adminOnly, (req, res) => {
    const userId = req.params.id;

    const query = "SELECT id, username, email, role FROM users WHERE id = ?";
    
    db.query(query, [userId], (err, results) => {
        if (err) {
            console.error(err);
            return res.send("Database error");
        }

        if (results.length === 0) {
            return res.send("User not found");
        }

        const rawUser = results[0];

        const decryptedUser = {
            id: rawUser.id, 
            username: decrypt(rawUser.username),
            email: decrypt(rawUser.email),
            role: decrypt(rawUser.role)
        };

        res.render("editUser", { user: decryptedUser });
    });
});

app.post("/admin/update/:id", authenticateToken, adminOnly, (req, res) => {
    const userId = req.params.id;
    const { username, email, role } = req.body;

    const encryptedUsername = encrypt(username);
    const encryptedEmail = encrypt(email);
    const encryptedRole = encrypt(role);

    const query = `
        UPDATE users 
        SET username = ?, email = ?, role = ? 
        WHERE id = ?
    `;

    db.query(query, [encryptedUsername, encryptedEmail, encryptedRole, userId], (err) => {
        if (err) {
            console.error(err);
            return res.send("Error updating user.");
        }

        res.redirect("/admin"); 
    });
});

app.get("/admin", authenticateToken, adminOnly, (req, res) => {
    const view = req.query.view || "users"; // default view

    if (view === "logs") {
        const logsQuery = "SELECT * FROM logs ORDER BY time DESC";

        return db.query(logsQuery, (err, results) => {
            if (err) {
                console.error("Error fetching logs:", err);
                return res.render("admin", {
                    username: req.user.username,
                    view,
                    logs: [],
                    users: []
                });
            }

            const logs = results.map(log => ({
                id: log.id,
                type: decrypt(log.type),
                description: decrypt(log.description),
                time: log.time
            }));

            res.render("admin", {
                username: req.user.username,
                view,
                logs,
                users: []
            });
        });
    }

    // DEFAULT: USERS VIEW
    const usersQuery = "SELECT * FROM users";

    db.query(usersQuery, (err, results) => {
        if (err) {
            console.error("Error fetching users:", err);
            return res.render("admin", {
                username: req.user.username,
                view,
                users: [],
                logs: []
            });
        }

        const users = results.map(u => ({
            id: u.id,
            username: decrypt(u.username),
            email: decrypt(u.email),
            role: decrypt(u.role),
            created_at: u.created_at
        }));

        res.render("admin", {
            username: req.user.username,
            view,
            users,
            logs: []
        });
    });
});



app.post("/admin/delete/:id", authenticateToken, (req, res) => {

    if (req.user.role !== "admin") return res.status(403).send("Forbidden");

    const userId = req.params.id;

    // Prevent deleting yourself
    const findSelfQuery = "SELECT id FROM users";
    db.query(findSelfQuery, [], (err, users) => {
        if (err) return res.status(500).send("Database error");

        let current = null;

        for (const u of users) {
            if (decrypt(u.username) === req.user.username) {
                current = u.id;
                break;
            }
        }

        if (current == userId) {
            return res.status(400).send("Admin cannot delete himself.");
        }

        const deleteQuery = "DELETE FROM users WHERE id = ?";
        db.query(deleteQuery, [userId], (err2) => {
            if (err2) return res.status(500).send("Delete failed.");

            return res.redirect("/admin");
        });

    });
});


app.post("/admin/update/:id", authenticateToken, (req, res) => {

    if (req.user.role !== "admin") return res.status(403).send("Forbidden");

    const userId = req.params.id;
    let { username, email, role } = req.body;

    if (!username || !email || !role) {
        return res.status(400).send("Missing required fields");
    }

    // Encrypt values
    const encUsername = encrypt(username);
    const encEmail = encrypt(email);
    const encRole = encrypt(role);

    const updateQuery = `
        UPDATE users 
        SET username = ?, email = ?, role = ?
        WHERE id = ?
    `;

    db.query(updateQuery, [encUsername, encEmail, encRole, userId], (err) => {
        if (err) {
            console.error("Update failed:", err);
            return res.status(500).send("Update failed");
        }

        return res.redirect("/admin");
    });
});


app.post("/change-password", authenticateToken, (req, res) => {
    const userId = req.session.userId;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        return res.render("change-password", { 
            error: "All fields are required.", 
            success: null 
        });
    }

    db.query("SELECT password FROM users WHERE id = ?", [userId], async (err, results) => {
        if (err || results.length === 0) {
            console.error(err);
            return res.render("change-password", { 
                error: "User not found.", 
                success: null 
            });
        }
        const newHashedPassword = await bcrypt.hash(newPassword, 10);


        const storedHashedPassword = results[0].password;

        try {
            const match = await bcrypt.compare(currentPassword, storedHashedPassword);
            if (!match) {
                return res.render("change-password", { 
                    error: "Current password is incorrect.", 
                    success: null 
                });
            }

            const newHashedPassword = await bcrypt.hash(newPassword, 10);

            db.query("UPDATE users SET password = ? WHERE id = ?", [newHashedPassword, userId], (err2) => {
                if (err2) {
                    console.error(err2);
                    return res.render("change-password", { 
                        error: "Could not update password.", 
                        success: null 
                    });
                }

                res.render("change-password", { 
                    error: null, 
                    success: "Password updated successfully!" 
                });
            });

        } catch (compareErr) {
            console.error(compareErr);
            return res.render("change-password", { 
                error: "Something went wrong.", 
                success: null 
            });
        }
    });
});



app.post("/admin/add-user", async (req, res) => {
  const { username, email, password, role } = req.body;

  if (!username || !email || !password || !role) {
    return res.render("admin-add-user", { error: "All fields required" });
  }

  try {
    /* ========= PASSWORD ========= */
    let finalPassword = password;
    if (security.password_hashing) {
      finalPassword = await bcrypt.hash(password, 10);
    }

    /* ========= USERNAME ========= */
    let finalUsername = username;
    if (security.encryption) {
      finalUsername = encrypt(username);
    }

    /* ========= EMAIL ========= */
    let finalEmail = email;
    if (security.encryption) {
      finalEmail = encrypt(email);
    }

    /* ========= ROLE ========= */
    let finalRole = role;
    if (security.encryption) {
      finalRole = encrypt(role);
    }

    const sql = `
      INSERT INTO users (username, email, password, role)
      VALUES (?, ?, ?, ?)
    `;

    db.query(
      sql,
      [finalUsername, finalEmail, finalPassword, finalRole],
      (err) => {
        if (err) {
          console.error(err);
          return res.render("admin-add-user", { error: "User creation failed" });
        }

        logEvent("Admin Action", `User created: ${username}`);
        res.redirect("/admin");
      }
    );

  } catch (err) {
    console.error(err);
    res.render("admin-add-user", { error: "Server error" });
  }
});


app.get("/admin/add-user", (req, res) => {
  res.render("admin-add-user");
});



app.post("/upgrade", authenticateToken, (req, res) => {
  const { role } = req.body;
  // console.log("Upgrade Request Body:", req.body);

  // Verify the role is valid
  if (role !== "free" && role !== "premium") {
    return res.render("upgrade", {
      error: "Invalid role selected.",
      username: req.user.username,
      role: req.user.role,
      message: null
    });
  }

  // Find the user first
  const findUserQuery = 'SELECT * FROM users';
  db.query(findUserQuery, [], async (err, results) => {
    if (err) {
      console.error('Error finding user:', err);
      return res.render("upgrade", {
        error: "Database error.",
        username: req.user.username,
        role: req.user.role,
        message: null
      });
    }

    // Find user by decrypting usernames
    let user = null;
    for (const result of results) {
      try {
        const decryptedUsername = security.encryption ? decrypt(result.username) : result.username;
        if (decryptedUsername === req.user.username) {
          user = result;
          break;
        }
      } catch (e) {
        console.error('Error decrypting username during search:', e);
        continue;
      }
    }

    if (!user) {
      return res.render("upgrade", {
        error: "User not found.",
        username: req.user.username,
        role: req.user.role,
        message: null
      });
    }

    try {
      // Encrypt the new role
      const encryptedRole = encrypt(role);

      // Update the user's role
      const updateQuery = "UPDATE users SET role = ? WHERE id = ?";
      db.query(updateQuery, [encryptedRole, user.id], (updateErr, result) => {
        if (updateErr) {
          console.error("Error updating user role:", updateErr);
          return res.render("upgrade", {
            error: "Could not update role.",
            username: req.user.username,
            role: req.user.role,
            message: null
          });
        }

        // Generate new token with updated role
        const updatedUser = { 
          username: req.user.username, 
          role: role 
        };
        const newToken = generateToken(updatedUser);

        // Set the new token in the cookie
        res.cookie("token", newToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          maxAge: 3600000
        });

        logEvent("Role Change", `User ${req.user.username} changed role to ${role}.`);

        return res.render("upgrade", {
          message: `Your role has been updated to ${role}.`,
          username: req.user.username,
          role: role,
          error: null
        });
      });
    } catch (error) {
      console.error("Error during role update:", error);
      return res.render("upgrade", {
        error: "Error updating role.",
        username: req.user.username,
        role: req.user.role,
        message: null
      });
    }
  });
});

app.get('/download/secret', authenticateToken, (req, res) => {

  if (req.user.role === 'premium') {

    const filePath = path.join(__dirname,'/public/images/secret.pdf' );
    res.download(filePath, 'Exclusive-Content.pdf', (err) => {
  
    if (err) {
      console.error('Error sending file:', err);
      res.status(500).send('Could not download the file.');
    }
  });
  
  } else {
  res.status(403).send('Access denied: Premium members only.');
  }  
  //Premium Access
  logEvent('Premium Access', `Premium resource accessed by: ${req.user.username}`);
});



app.get('/dashboard', authenticateToken, (req, res) => {
  // Get all users and find the matching one after decryption
  const findUserQuery = 'SELECT * FROM users';
  if (req.user.role === 'admin') {
    return res.redirect('/admin');
  }
  db.query(findUserQuery, [], (err, results) => {
    if (err) {
      console.error('Error retrieving users:', err);
      return res.render('dashboard', { 
        error: 'Database error.', 
        username: req.user.username,
        role: 'unknown',
        email: '',
        userId: '',
        createdAt: '',
        message: null
      });
    }

    // Find user by decrypting usernames
    let user = null;
    for (const result of results) {
      try {
        const decryptedUsername = security.encryption ? decrypt(result.username) : result.username;
        if (decryptedUsername === req.user.username) {
          user = result;
          break;
        }
      } catch (e) {
        console.error('Error decrypting username during search:', e);
        continue;
      }
    }

    if (!user) {
      return res.render('dashboard', { 
        error: 'User not found.', 
        username: req.user.username,
        role: 'unknown',
        email: '',
        userId: '',
        createdAt: '',
        message: null
      });
    }

    try {
      // Decrypt user data
      const decryptedUser = {
        id: user.id,
        username: decrypt(user.username),
        email: decrypt(user.email),
        role: decrypt(user.role),
        created_at: user.created_at
      };

      return res.render('dashboard', {
        username: decryptedUser.username,
        role: decryptedUser.role,
        userId: decryptedUser.id,
        email: decryptedUser.email,
        createdAt: decryptedUser.created_at,
        error: null,
        message: null
      });

    } catch (error) {
      console.error('Error processing user data:', error);
      return res.render('dashboard', { 
        error: 'Error loading user data', 
        username: req.user.username,
        role: 'unknown',
        email: '',
        userId: '',
        createdAt: '',
        message: null
      });
    }
  });
});


app.get("/change-password", (req, res) => {
    if (!req.session.userId) {
        return res.redirect("/login");
    }

    res.render("change-password", { error: null, success: null });
});



app.get("/upgrade", authenticateToken, (req, res) => {

  if (req.user.role === 'admin') {
    return res.redirect('/admin');
  }

  res.render("upgrade", { username: req.user.username, role: req.user.role });
});

app.get("/logout", (req, res) => {
  res.clearCookie("token"); // Remove the JWT cookie
  res.redirect("/login");
});

app.get('/signup', (req, res) =>{
    res.render('signup');
});


https.createServer(options, app).listen(PORT, () => {
  console.log('HTTPS Server running on https://localhost:' + PORT);
  console.log(`Serving static files from: ${path.join(__dirname, 'public')}`);

});

