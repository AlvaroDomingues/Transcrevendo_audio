import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { GuidePage, GuidesIndexPage } from "./pages/GuidePage";
import { LegalPage } from "./pages/LegalPage";
import { ProcessingPage } from "./pages/ProcessingPage";
import { ResultPage } from "./pages/ResultPage";
import { NotFoundPage } from "./pages/NotFoundPage";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "processando/:id", element: <ProcessingPage /> },
      { path: "resultado/:id", element: <ResultPage /> },
      { path: "guias", element: <GuidesIndexPage /> },
      { path: "guias/:slug", element: <GuidePage /> },
      { path: "privacidade", element: <LegalPage /> },
      { path: "termos", element: <LegalPage /> },
      { path: "cookies", element: <LegalPage /> },
      { path: "precisao", element: <LegalPage /> },
      { path: "contato", element: <LegalPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
export default function App() {
  return <RouterProvider router={router} />;
}
