// import { MongoClient } from 'mongodb';
// const uri = "mongodb+srv://vaishnavibhadana2_db_user:0AD7gsOD26TZ46Xc@ragpipeline.fjfvz15.mongodb.net/?appName=RagPipeline";
// const dbName = "rag";

// let client;
// let db;

// export async function connectToMongo() {
//     if (db) return db;
//     if (!uri) {
//         console.error("❌ MONGO_URI is not set");
//         throw new Error("MONGO_URI is not set");
//     }

//     client = new MongoClient(uri, { useUnifiedTopology: true });

//     try {
//         await client.connect();
//         // verify the connection by pinging the server
//         await client.db(dbName).command({ ping: 1 });
//         db = client.db(dbName);
//         console.log("✅ MongoDB connected");
//         return db;
//     } catch (err) {
//         console.error("❌ Failed to connect to MongoDB:", err.message || err);
//         // ensure any partial client is closed
//         try {
//             if (client) await client.close();
//         } catch (closeErr) {
//             console.error("⚠️ Error closing MongoDB client after failed connect:", closeErr.message || closeErr);
//         }
//         client = null;
//         db = null;
//         throw err;
//     }
// }

// async function getDB() {
//     if (!db) {
//         await connectToMongo();
//     }
//     return db;
// }

// export async function getCollection(collectionName) {
//     const database = await getDB();
//     return database.collection(collectionName);
// }

// export async function closeConn() {
//     await db.close();
// }

// // module.exports = {
// //     connectToMongo,
// //     getDB,
// //     getCollection,
// //     closeConn
// // };
// backend/db.js
import { MongoClient, ServerApiVersion } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

// const uri = "mongodb+srv://ayanruzdan_db_user:aXekNqlmWLIOV6Gh@ragcluster.drd6egi.mongodb.net/?appName=ragcluster";
const uri = process.env.MONGO_DB_URI
const dbName = "rag";

if (!uri) {
  throw new Error("❌ MONGO_DB_URI is not set in .env file");
}

let client;
let db;

export async function connectToMongo() {
  if (db) return db; // already connected

  try {
    client = new MongoClient(uri, {
      serverApi: {
        version: ServerApiVersion.v1,
        strict: false,
        deprecationErrors: true,
      },
      ssl: true,
      connectTimeoutMS: 10000,
    });

    await client.connect();
    await client.db(dbName).command({ ping: 1 });

    db = client.db(dbName);
    console.log("✅ MongoDB connection successful");
    return db;
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err.message || err);
    if (client) await client.close().catch(() => {});
    client = null;
    db = null;
    throw err;
  }
}

async function getDB() {
  if (!db) await connectToMongo();
  return db;
}

export async function getCollection(collectionName) {
  const database = await getDB();
  return database.collection(collectionName);
}

export async function closeConn() {
  if (client) await client.close();
  db = null;
  client = null;
}
