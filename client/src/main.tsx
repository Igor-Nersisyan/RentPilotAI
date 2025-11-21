import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { queryClient } from "./lib/queryClient";

// Clear cache before rendering to ensure fresh data for new sessions
queryClient.clear();

createRoot(document.getElementById("root")!).render(<App />);
