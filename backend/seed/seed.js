// scripts/generate_handout_embeddings.js
import fs from "fs";
import dotenv from "dotenv";
import { GoogleGenerativeAI } from '@google/generative-ai'
import { closeConn, getCollection } from "../db.js"; // keep as your project uses

dotenv.config();

const genAI = new GoogleGenerativeAI("AIzaSyAaFO2fHa6f-Ndc9c2WqzB8uRv2MDT_M0A");

/**
 * Flatten a handout record (from the JSON we generated) into a single text blob
 * suitable for embedding generation.
 */
function flattenHandout(record) {
  const {
    handout_number,
    title,
    section,
    situation,
    common_thoughts = [],
    observable_signs = [],
    why_it_happens = "",
    what_helps = [],
    suggested_activity = null,
    exercise_available = false,
    recommended_action_to_perform = "N/A",
    note = "",
  } = record;

  const commonThoughtsText =
    common_thoughts.length > 0 ? common_thoughts.join("; ") : "No common thoughts listed.";
  const observableSignsText =
    observable_signs.length > 0 ? observable_signs.join("; ") : "No observable signs listed.";
  const whatHelpsText =
    what_helps.length > 0 ? what_helps.join("; ") : "No suggested methods listed.";

  let suggestedActivityText = "No suggested activity.";
  if (suggested_activity && suggested_activity.name) {
    const stepsText = Array.isArray(suggested_activity.steps)
      ? suggested_activity.steps.join(" | ")
      : String(suggested_activity.steps || "");
    suggestedActivityText = `Activity: ${suggested_activity.name}. Steps: ${stepsText}`;
  }

  // Build a compact, descriptive text blob
  return [
    `Handout #${handout_number} — ${title}`,
    `Section: ${section}`,
    `Situation: ${situation}`,
    `Common Thoughts: ${commonThoughtsText}`,
    `Observable Signs: ${observableSignsText}`,
    `Why It Happens: ${why_it_happens || why_it_happens === "" ? why_it_happens : why_it_happens}`,
    `What Helps: ${whatHelpsText}`,
    suggestedActivityText,
    `Exercise Available: ${exercise_available}`,
    `Recommended Action: ${recommended_action_to_perform}`,
    `Note: ${note}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function generateAndStoreEmbeddings() {
  try {
    // 1️⃣ Read handouts data (update path if your file is elsewhere)
    const filePath = "./seed/insurance_data.json"; // change if necessary
    if (!fs.existsSync(filePath)) {
      throw new Error(`Input file not found at ${filePath}. Please place the handouts JSON there.`);
    }

    const fileData = fs.readFileSync(filePath, "utf-8");
    const handoutsArray = JSON.parse(fileData);
    console.log(`📄 Loaded ${handoutsArray.length} handout records`);

    const documents = [];

    // 2️⃣ Generate embeddings for each record
    for (const record of handoutsArray) {
      const textChunk = flattenHandout(record);

      // call OpenAI embeddings
      const model = genAI.getGenerativeModel({ model: "text-embedding-004" });
      const result = await model.embedContent(textChunk);

      const embedding = result.embedding.values;

      // create doc with original fields + flattened text + embedding
      const doc = {
        handout_number: record.handout_number,
        title: record.title,
        section: record.section,
        situation: record.situation,
        common_thoughts: record.common_thoughts ?? [],
        observable_signs: record.observable_signs ?? [],
        why_it_happens: record.why_it_happens ?? "",
        what_helps: record.what_helps ?? [],
        suggested_activity: record.suggested_activity ?? null,
        exercise_available: Boolean(record.exercise_available),
        recommended_action_to_perform: record.recommended_action_to_perform ?? "N/A",
        note: record.note ?? "",
        // fields used for vector search / retrieval
        text: textChunk.trim(),
        embedding,
        created_at: new Date(),
      };

      documents.push(doc);
      console.log(`✅ Generated embedding for handout #${record.handout_number}: ${record.title}`);
    }

    // 3️⃣ Connect to MongoDB collection
    // NOTE: adjust this if your getCollection signature requires DB name.
    const collection = await getCollection("medselfhelp_embeddings"); // keep as your helper expects

    // 4️⃣ Insert all documents in bulk
    if (documents.length > 0) {
      await collection.insertMany(documents);
      console.log(`🎯 Inserted ${documents.length} documents into MongoDB.`);
    } else {
      console.log("No documents to insert.");
    }

    // 5️⃣ Close DB connection if you have helper
    if (typeof closeConn === "function") {
      await closeConn();
    }
  } catch (error) {
    console.error("❌ Error:", error);
    // ensure DB closed if possible
    try {
      if (typeof closeConn === "function") await closeConn();
    } catch (e) {
      /* ignore close errors */
    }
  }
}

generateAndStoreEmbeddings();
