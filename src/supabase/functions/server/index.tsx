import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";
const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-17dd3838/health", (c) => {
  return c.json({ status: "ok" });
});

// User Profile Endpoints

// Create or update user profile
app.post("/make-server-17dd3838/users", async (c) => {
  try {
    const body = await c.req.json();
    const { userId, profile } = body;

    if (!userId || !profile) {
      return c.json({ error: "userId and profile are required" }, 400);
    }

    // Store user profile
    await kv.set(`user:${userId}`, {
      ...profile,
      userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Initialize daily tracking for today
    const today = new Date().toISOString().split('T')[0];
    const existingDaily = await kv.get(`daily:${userId}:${today}`);
    
    if (!existingDaily) {
      await kv.set(`daily:${userId}:${today}`, {
        date: today,
        waterGlasses: 0,
        meals: [],
        totalProtein: 0,
        totalFiber: 0,
      });
    }

    return c.json({ success: true, userId });
  } catch (error) {
    console.log("Error creating/updating user:", error);
    return c.json({ error: "Failed to create/update user" }, 500);
  }
});

// Get user profile
app.get("/make-server-17dd3838/users/:userId", async (c) => {
  try {
    const userId = c.req.param("userId");
    const user = await kv.get(`user:${userId}`);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    return c.json({ user });
  } catch (error) {
    console.log("Error fetching user:", error);
    return c.json({ error: "Failed to fetch user" }, 500);
  }
});

// Hydration Endpoints

// Add water consumption
app.post("/make-server-17dd3838/hydration/:userId", async (c) => {
  try {
    const userId = c.req.param("userId");
    const body = await c.req.json();
    const { glasses = 1 } = body;

    const today = new Date().toISOString().split('T')[0];
    const key = `daily:${userId}:${today}`;
    
    // Get current daily data
    let dailyData = await kv.get(key);
    
    if (!dailyData) {
      dailyData = {
        date: today,
        waterGlasses: 0,
        meals: [],
        totalProtein: 0,
        totalFiber: 0,
      };
    }

    // Update water consumption
    dailyData.waterGlasses = (dailyData.waterGlasses || 0) + glasses;
    dailyData.lastUpdated = new Date().toISOString();

    await kv.set(key, dailyData);

    return c.json({ success: true, waterGlasses: dailyData.waterGlasses });
  } catch (error) {
    console.log("Error adding water consumption:", error);
    return c.json({ error: "Failed to add water consumption" }, 500);
  }
});

// Get hydration data for a specific date
app.get("/make-server-17dd3838/hydration/:userId/:date", async (c) => {
  try {
    const userId = c.req.param("userId");
    const date = c.req.param("date");
    
    const dailyData = await kv.get(`daily:${userId}:${date}`);

    if (!dailyData) {
      return c.json({ 
        date,
        waterGlasses: 0,
        meals: [],
        totalProtein: 0,
        totalFiber: 0,
      });
    }

    return c.json({ data: dailyData });
  } catch (error) {
    console.log("Error fetching hydration data:", error);
    return c.json({ error: "Failed to fetch hydration data" }, 500);
  }
});

// Get hydration history (last N days)
app.get("/make-server-17dd3838/hydration/:userId", async (c) => {
  try {
    const userId = c.req.param("userId");
    const days = parseInt(c.req.query("days") || "7");
    
    const allKeys = await kv.getByPrefix(`daily:${userId}:`);
    
    // Sort by date descending and take last N days
    const sortedData = allKeys
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, days);

    return c.json({ history: sortedData });
  } catch (error) {
    console.log("Error fetching hydration history:", error);
    return c.json({ error: "Failed to fetch hydration history" }, 500);
  }
});

// Nutrition Endpoints

// Add meal
app.post("/make-server-17dd3838/nutrition/:userId", async (c) => {
  try {
    const userId = c.req.param("userId");
    const body = await c.req.json();
    const { meal } = body;

    if (!meal) {
      return c.json({ error: "meal data is required" }, 400);
    }

    const today = new Date().toISOString().split('T')[0];
    const key = `daily:${userId}:${today}`;
    
    // Get current daily data
    let dailyData = await kv.get(key);
    
    if (!dailyData) {
      dailyData = {
        date: today,
        waterGlasses: 0,
        meals: [],
        totalProtein: 0,
        totalFiber: 0,
      };
    }

    // Add meal
    dailyData.meals = dailyData.meals || [];
    dailyData.meals.push({
      ...meal,
      timestamp: new Date().toISOString(),
    });

    // Update totals
    dailyData.totalProtein = dailyData.meals.reduce((sum, m) => sum + (m.protein || 0), 0);
    dailyData.totalFiber = dailyData.meals.reduce((sum, m) => sum + (m.fiber || 0), 0);
    dailyData.lastUpdated = new Date().toISOString();

    await kv.set(key, dailyData);

    return c.json({ 
      success: true, 
      totalProtein: dailyData.totalProtein,
      totalFiber: dailyData.totalFiber,
    });
  } catch (error) {
    console.log("Error adding meal:", error);
    return c.json({ error: "Failed to add meal" }, 500);
  }
});

// Get today's summary
app.get("/make-server-17dd3838/summary/:userId", async (c) => {
  try {
    const userId = c.req.param("userId");
    const today = new Date().toISOString().split('T')[0];
    
    const user = await kv.get(`user:${userId}`);
    const dailyData = await kv.get(`daily:${userId}:${today}`);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    const summary = {
      user,
      daily: dailyData || {
        date: today,
        waterGlasses: 0,
        meals: [],
        totalProtein: 0,
        totalFiber: 0,
      },
    };

    return c.json(summary);
  } catch (error) {
    console.log("Error fetching summary:", error);
    return c.json({ error: "Failed to fetch summary" }, 500);
  }
});

Deno.serve(app.fetch);