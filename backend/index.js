import dotenv from 'dotenv'
import express from 'express'
import bodyParser from 'body-parser'
import cors from 'cors'
import { getCollection } from './db.js'
import { GoogleGenerativeAI } from '@google/generative-ai'

dotenv.config()
const app = express();
app.use(cors());
app.use(bodyParser.json());

// const genAI = new GoogleGenerativeAI("AIzaSyAaFO2fHa6f-Ndc9c2WqzB8uRv2MDT_M0A");
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY)
function buildAggregationPipeline(queryEmbedding) {
  return [
    {
      $vectorSearch: {
        queryVector: queryEmbedding,
        path: "embedding",
        numCandidates: 200,
        limit: 10,
        index: "medselfhelp_vector_index",
        similarity: "cosine",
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
        score: {
          $meta: "vectorSearchScore",
        },
      },
    },
  ];
}

async function getEmbeddings(query) {
  const model = genAI.getGenerativeModel({ model: "text-embedding-004" });
  const result = await model.embedContent(query);
  return result.embedding.values;
}

async function getAnswerFromLLM(query, context) {
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  const prompt = `
You are a compassionate companion chatbot that helps users with OCD.
Use only the context below to respond.

Context:
${context}

Question:
${query}

Guidelines:
- Avoid giving medical advice or diagnosis.
- Understand user's situation and tell them to do the "recommended_action_to_perform".
- If "suggested_activity" is available, suggest it.
- If no relevant info found, say so politely.
`;

  const result = await model.generateContent(prompt);
  const text = result.response.text();
  return text;
}

app.post("/ask", async (req, res) => {
  const { query } = req.body;
  if (!query) return res.status(400).json({ error: "Query is required" });

    try {
      const queryEmbedding = await getEmbeddings(query);
      console.log(`Query Embedding looks like this: ${queryEmbedding} and type of queryEmbedding is `, typeof queryEmbedding)

      const collection = await getCollection("medselfhelp_embeddings");
      console.log(`\nCollection name: ${collection.collectionName}`)

      const pipeline = buildAggregationPipeline(queryEmbedding);
      console.log(`pipeline looks like this ${pipeline} and typeof pipeline is `, typeof pipeline)
      const results = await collection.aggregate(pipeline).toArray();
      console.log(`Results look like this ${results} and typeof results is `, typeof results)

      console.log(`DEBUG: Retrieved ${results.length} results`);

      if (results.length === 0) {
        return res.json({
          answer:
            "I couldn't find any relevant information for your question. Try rephrasing or asking something else.",
        });
      }

      const context = results
        .map(
          (r) =>
            `Title: ${r.title}\nSection: ${r.section}\nSituation: ${r.situation}\nWhat Helps: ${Array.isArray(r.what_helps) ? r.what_helps.join("; ") : r.what_helps}\nSuggested Activity: ${r.suggested_activity?.name || "N/A"
            }\nRecommended Action: ${r.recommended_action_to_perform}\n\n`
        )
        .join("\n");

      const answer = await getAnswerFromLLM(query, context);

      res.json({ answer });
    } catch (error) {
      console.error("❌ Error:", error);
      res.status(500).json({ error: error.message });
    }
});

/**
 * Start server
 */
const PORT = process.env.PORT || 8080;
app.listen(PORT, () =>
  console.log(`🚀 OCD Companion RAG (Gemini) server running on port ${PORT}`)
);