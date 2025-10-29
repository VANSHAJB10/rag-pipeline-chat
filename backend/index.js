// import express from "express";
// import bodyParser from "body-parser";
// import dotenv from "dotenv";
// import OpenAI from "openai";
// import cors from 'cors';
// import { getCollection } from "./db.js";

// dotenv.config();

// const app = express();
// app.use(bodyParser.json()); // ✅ To parse JSON request bodies
// app.use(cors())
// const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// function buildAggragationPipeline(queryEmbedding) {
//     return [
//         {
//             $vectorSearch: {
//                 queryVector: queryEmbedding,
//                 path: "embedding",
//                 numCandidates: 10,
//                 limit: 3,
//                 index: "insurance_vector_index", // ✅ Make sure this matches your Atlas index name
//             },
//         },
//         {
//             $project: {
//                 text: 1,
//                 score: { $meta: "vectorSearchScore" },
//             },
//         },
//     ]
// }

// async function getEmbeddings(query) {
//     const embeddingResponse = await openai.embeddings.create({
//         model: "text-embedding-3-small",
//         input: query,
//         dimensions: 512, // Optional but recommended for consistent setup
//     });
//     const queryEmbedding = embeddingResponse.data[0].embedding;
//     return queryEmbedding || [];
// }

// async function getAnswerFromLLM(query, context) {
//     const completion = await openai.chat.completions.create({
//         model: "gpt-4o-mini",
//         messages: [
//             {
//                 role: "system",
//                 content: "You are a helpful and compassionate assistant that is a companion for OCD patients and answers questions based on the provided context.",
//             },
//             {
//                 role: "user",
//                 content: `Context:\n${context}\n\nQuestion: ${query}`,
//             },
//         ],
//     });
//     const answer = completion.choices[0].message.content;
//     return answer;
// }
// // ✅ Ask endpoint - complete RAG pipeline
// app.post("/ask", async (req, res) => {
//     const { query } = req.body;
//     if (!query) return res.status(400).json({ error: "Query is required" });

//     try {
//         // 1️⃣ Generate query embedding
//         const queryEmbedding = await getEmbeddings(query);
//         // 2️⃣ Search most relevant chunks from MongoDB
//         const collection = await getCollection('medselfhelp_embeddings');
//         const pipeline = buildAggragationPipeline(queryEmbedding);
//         // R- Retrival Part
//         const results = await collection.aggregate(pipeline).toArray();
//         if (results.length === 0) {
//             return res.json({ answer: "No relevant information found." });
//         }
//         // Combine top results into context
//         const context = results.map((r) => r.text).join("\n\n");
//         // 3️⃣ Send to GPT to generate final answer
//         const answer = await getAnswerFromLLM(query, context);
//         res.json({ answer });
//     } catch (error) {
//         console.error("❌ Error:", error);
//         res.status(500).json({ error: error.message });
//     }
// });

// // ✅ Start server
// const PORT = process.env.PORT || 8080;
// app.listen(PORT, () => console.log(`🚀 RAG server running on port ${PORT}`));








import express from "express";
import bodyParser from "body-parser";
import dotenv from "dotenv";
import OpenAI from "openai";
import cors from "cors";
import { getCollection } from "./db.js";

dotenv.config();

const app = express();
app.use(bodyParser.json());
app.use(cors());

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/**
 * Builds the vector search aggregation pipeline
 */
function buildAggregationPipeline(queryEmbedding) {
  return [
    {
      $vectorSearch: {
        queryVector: queryEmbedding,
        path: "embedding",
        numCandidates: 200,
        limit: 10,
        index: "medselfhelp_vector_index", // ✅ must match your Atlas index name
        similarity: "cosine", // ensure this matches your Atlas index config
      },
    },
    {
      $project: {
        title: 1,
        section: 1,
        situation: 1,
        what_helps: 1,
        suggested_activity: 1,
        recommended_action_to_perform: 1,
        text: 1,
        score: { $meta: "vectorSearchScore" },
      },
    },
  ];
}

/**
 * Generate query embeddings
 */
async function getEmbeddings(query) {
  const embeddingResponse = await openai.embeddings.create({
    model: "text-embedding-3-small",
    input: query,
    dimensions: 512
  });
  return embeddingResponse.data[0].embedding || [];
}

/**
 * Query the LLM using the top search results as context
 */
async function getAnswerFromLLM(query, context) {
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are a compassionate companion chatbot that helps users with OCD by answering questions based on the provided context from . Avoid giving medical advice or diagnosis. User will either initiatie a chat to which you have to understand the situation of user and tell user to do the recommended_action_to_perform. if the the exercise_available is true then you have to suggest the suggested_activity name to user. If user asks any question related to ocd or mental health you have to answer them based on the context provided. If the context does not have any relevant information, politely inform the user that you couldn't find relevant information and suggest them to rephrase or ask something else.",
      },
      {
        role: "user",
        content: `Context:\n${context}\n\nQuestion: ${query}`,
      },
    ],
  });

  return completion.choices[0].message.content;
}

/**
 * /ask endpoint — Full RAG pipeline
 */
app.post("/ask", async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: "Query is required" });

  try {
    // 1️⃣ Generate query embedding
    const queryEmbedding = await getEmbeddings(query);
    console.log(
      "DEBUG: Query Embedding generated" +
        (queryEmbedding.length
          ? "with length " + queryEmbedding.length
          : "but empty")
    );

    // 2️⃣ Connect to MongoDB and run vector search
    const collection = await getCollection("medselfhelp_embeddings"); // ✅ your handout collection
    console.log("DEBUG: Collection obtained:", collection.collectionName);
    const pipeline = buildAggregationPipeline(queryEmbedding);
    //console.log("DEBUG: Aggregation pipeline:", JSON.stringify(pipeline, null, 2));
    const results = await collection.aggregate(pipeline).toArray();
    console.log(`DEBUG: Retrieved ${results.length} results from vector search`);

    if (results.length === 0) {
      return res.json({
        answer:
          "I couldn't find any relevant information for your question. Try rephrasing or asking something else.",
      });
    }

    // 3️⃣ Combine top results into a clean context
    const context = results
      .map(
        (r) =>
          `Title: ${r.title}\nSection: ${r.section}\nSituation: ${r.situation}\nWhat Helps: ${Array.isArray(r.what_helps) ? r.what_helps.join("; ") : r.what_helps}\nSuggested Activity: ${
            r.suggested_activity?.name || "N/A"
          }\nRecommended Action: ${r.recommended_action_to_perform}\n\n`
      )
      .join("\n");

    // 4️⃣ Pass context + query to GPT model for answer
    const answer = await getAnswerFromLLM(query, context);

    res.json({ answer });
  } catch (error) {
    console.error("❌ Error:", error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Start the server
 */
const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`🚀 OCD Companion RAG server running on port ${PORT}`));
