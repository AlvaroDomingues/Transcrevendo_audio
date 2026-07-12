import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { LegalPage } from "./pages/LegalPage";
import { ProcessingPage } from "./pages/ProcessingPage";
import { ResultPage } from "./pages/ResultPage";

const router = createBrowserRouter([{ path: "/", element: <Layout />, children: [
  { index: true, element: <HomePage /> }, { path: "processando/:id", element: <ProcessingPage /> },
  { path: "resultado/:id", element: <ResultPage /> }, { path: ":page", element: <LegalPage /> },
]}]);
export default function App() { return <RouterProvider router={router} />; }

