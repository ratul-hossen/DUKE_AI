export interface Branding {
  name: string;
  tagline: string;
  accent: string;
  avatar: "eagle";
  imageDataUrl: string;
}

export const DEFAULT_BRANDING: Branding = {
  name: "Duke AI",
  tagline: "The Duke of Edinburgh's Award Programme Assistant",
  accent: "#f59e0b",
  avatar: "eagle",
  imageDataUrl: "",
};

export const DEFAULT_GREETING = "Hey, I'm Duke AI. What can I do for you?";
