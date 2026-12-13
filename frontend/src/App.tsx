import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Layout } from "./components/Layout";
import { appRoutes } from "./routes";

const router = createBrowserRouter(appRoutes);
export default function App() {
  return <RouterProvider router={router} />;
}
