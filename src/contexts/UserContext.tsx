import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";

interface UserProfile {
  name: string;
  age: number;
  gender: "male" | "female" | "other";
  weight: number; // kg
  height: number; // cm
  activityLevel: "sedentary" | "light" | "moderate" | "very";
}

interface NutritionalNeeds {
  dailyProtein: number; // gramos
  dailyFiber: number; // gramos
  dailyWater: number; // vasos (250ml cada uno)
  proteinPerMeal: number;
  fiberPerMeal: number;
}

interface MealIntake {
  protein: number;
  fiber: number;
}

interface DailyProgress {
  date: string;
  isBalanced: boolean;
  waterGlasses: number;
  totalProtein: number;
  totalFiber: number;
}

interface UserContextType {
  profile: UserProfile | null;
  nutritionalNeeds: NutritionalNeeds | null;
  userId: string | null;
  setProfile: (profile: UserProfile) => Promise<void>;
  mealIntakes: {
    breakfast: MealIntake;
    lunch: MealIntake;
    dinner: MealIntake;
  };
  updateMealIntake: (meal: "breakfast" | "lunch" | "dinner", intake: MealIntake) => Promise<void>;
  getTotalIntake: () => { protein: number; fiber: number };
  waterGlasses: number;
  addWater: (glasses?: number) => Promise<void>;
  dailyHistory: DailyProgress[];
  getCurrentStreak: () => number;
  getLongestStreak: () => number;
  checkAndUpdateDailyProgress: () => void;
  refreshData: () => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfileState] = useState<UserProfile | null>(null);
  const [nutritionalNeeds, setNutritionalNeeds] = useState<NutritionalNeeds | null>(null);
  const [waterGlasses, setWaterGlasses] = useState(0);
  const [mealIntakes, setMealIntakes] = useState({
    breakfast: { protein: 0, fiber: 0 },
    lunch: { protein: 0, fiber: 0 },
    dinner: { protein: 0, fiber: 0 },
  });
  const [dailyHistory, setDailyHistory] = useState<DailyProgress[]>([]);

  // Generate or retrieve userId from localStorage
  useEffect(() => {
    let storedUserId = localStorage.getItem("lumi_user_id");
    if (!storedUserId) {
      storedUserId = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      localStorage.setItem("lumi_user_id", storedUserId);
    }
    setUserId(storedUserId);
  }, []);

  const calculateNutritionalNeeds = (profile: UserProfile): NutritionalNeeds => {
    // Proteína: 1.2g por kg de peso corporal (ajustado por actividad)
    let proteinMultiplier = 1.0;
    if (profile.activityLevel === "light") proteinMultiplier = 1.2;
    if (profile.activityLevel === "moderate") proteinMultiplier = 1.4;
    if (profile.activityLevel === "very") proteinMultiplier = 1.6;

    const dailyProtein = Math.round(profile.weight * proteinMultiplier);

    // Fibra: basado en género y edad
    let dailyFiber = 25;
    if (profile.gender === "male") {
      dailyFiber = profile.age < 50 ? 38 : 30;
    } else {
      dailyFiber = profile.age < 50 ? 25 : 21;
    }

    // Agua: basado en peso (30-35ml por kg, convertido a vasos de 250ml)
    const dailyWaterMl = profile.weight * 33; // 33ml por kg
    const dailyWater = Math.round(dailyWaterMl / 250); // convertir a vasos de 250ml

    return {
      dailyProtein,
      dailyFiber,
      dailyWater,
      proteinPerMeal: Math.round(dailyProtein / 3),
      fiberPerMeal: Math.round(dailyFiber / 3),
    };
  };

  const setProfile = async (newProfile: UserProfile) => {
    if (!userId) {
      console.error("No userId available");
      return;
    }

    setProfileState(newProfile);
    const needs = calculateNutritionalNeeds(newProfile);
    setNutritionalNeeds(needs);

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-17dd3838/users`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({
            userId,
            profile: newProfile,
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to save profile");
      }

      // Refresh data after saving profile
      await refreshData();
    } catch (error) {
      console.error("Error saving profile:", error);
    }
  };

  const addWater = async (glasses: number = 1) => {
    if (!userId) {
      console.error("No userId available");
      return;
    }

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-17dd3838/hydration/${userId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({ glasses }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to add water");
      }

      const data = await response.json();
      setWaterGlasses(data.waterGlasses);
    } catch (error) {
      console.error("Error adding water:", error);
    }
  };

  const updateMealIntake = async (meal: "breakfast" | "lunch" | "dinner", intake: MealIntake) => {
    if (!userId) {
      console.error("No userId available");
      return;
    }

    setMealIntakes((prev) => ({
      ...prev,
      [meal]: intake,
    }));

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-17dd3838/nutrition/${userId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${publicAnonKey}`,
          },
          body: JSON.stringify({
            meal: {
              type: meal,
              protein: intake.protein,
              fiber: intake.fiber,
            },
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to save meal");
      }
    } catch (error) {
      console.error("Error saving meal:", error);
    }
  };

  const getTotalIntake = () => {
    const totalProtein = mealIntakes.breakfast.protein + mealIntakes.lunch.protein + mealIntakes.dinner.protein;
    const totalFiber = mealIntakes.breakfast.fiber + mealIntakes.lunch.fiber + mealIntakes.dinner.fiber;
    return { protein: totalProtein, fiber: totalFiber };
  };

  const refreshData = async () => {
    if (!userId) return;

    try {
      // Get today's summary
      const today = new Date().toISOString().split('T')[0];
      const summaryResponse = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-17dd3838/summary/${userId}`,
        {
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
          },
        }
      );

      if (summaryResponse.ok) {
        const summary = await summaryResponse.json();
        if (summary.daily) {
          setWaterGlasses(summary.daily.waterGlasses || 0);
          
          // Reconstruct meal intakes from meals array
          const meals = summary.daily.meals || [];
          const newMealIntakes = {
            breakfast: { protein: 0, fiber: 0 },
            lunch: { protein: 0, fiber: 0 },
            dinner: { protein: 0, fiber: 0 },
          };

          meals.forEach((meal: any) => {
            if (meal.type && newMealIntakes[meal.type as keyof typeof newMealIntakes]) {
              newMealIntakes[meal.type as keyof typeof newMealIntakes] = {
                protein: meal.protein || 0,
                fiber: meal.fiber || 0,
              };
            }
          });

          setMealIntakes(newMealIntakes);
        }
      }

      // Get history
      const historyResponse = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-17dd3838/hydration/${userId}?days=14`,
        {
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
          },
        }
      );

      if (historyResponse.ok) {
        const historyData = await historyResponse.json();
        const history = historyData.history || [];
        
        // Convert to DailyProgress format
        const formattedHistory: DailyProgress[] = history.map((day: any) => {
          const proteinMet = nutritionalNeeds ? day.totalProtein >= nutritionalNeeds.dailyProtein * 0.8 : false;
          const fiberMet = nutritionalNeeds ? day.totalFiber >= nutritionalNeeds.dailyFiber * 0.8 : false;
          
          return {
            date: day.date,
            isBalanced: proteinMet && fiberMet,
            waterGlasses: day.waterGlasses || 0,
            totalProtein: day.totalProtein || 0,
            totalFiber: day.totalFiber || 0,
          };
        });

        setDailyHistory(formattedHistory);
      }
    } catch (error) {
      console.error("Error refreshing data:", error);
    }
  };

  // Load data when userId is available
  useEffect(() => {
    if (userId) {
      refreshData();
    }
  }, [userId, nutritionalNeeds]);

  const getCurrentStreak = () => {
    let streak = 0;
    // Start from the end (most recent) and count backwards
    for (let i = dailyHistory.length - 1; i >= 0; i--) {
      if (dailyHistory[i].isBalanced) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  };

  const getLongestStreak = () => {
    let maxStreak = 0;
    let currentStreak = 0;
    
    dailyHistory.forEach((day) => {
      if (day.isBalanced) {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 0;
      }
    });
    
    return maxStreak;
  };

  const checkAndUpdateDailyProgress = () => {
    if (!nutritionalNeeds) return;
    
    const totalIntake = getTotalIntake();
    const proteinMet = totalIntake.protein >= nutritionalNeeds.dailyProtein * 0.8; // 80% threshold
    const fiberMet = totalIntake.fiber >= nutritionalNeeds.dailyFiber * 0.8;
    
    const isBalanced = proteinMet && fiberMet;
    return isBalanced;
  };

  return (
    <UserContext.Provider
      value={{
        userId,
        profile,
        nutritionalNeeds,
        setProfile,
        mealIntakes,
        updateMealIntake,
        getTotalIntake,
        waterGlasses,
        addWater,
        dailyHistory,
        getCurrentStreak,
        getLongestStreak,
        checkAndUpdateDailyProgress,
        refreshData,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
}
