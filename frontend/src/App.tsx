import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { GuidePage, GuidesIndexPage } from "./pages/GuidePage";
import { LegalPage } from "./pages/LegalPage";
import { ProcessingPage } from "./pages/ProcessingPage";
import { ResultPage } from "./pages/ResultPage";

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
      { path: ":page", element: <LegalPage /> },
    ],
  },
]);
export default function App() {
  return <RouterProvider router={router} />;
}
