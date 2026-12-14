import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { GuidePage, GuidesIndexPage } from "./pages/GuidePage";
import { LegalPage } from "./pages/LegalPage";
import { ProcessingPage } from "./pages/ProcessingPage";
import { ResultPage } from "./pages/ResultPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export const publicRoutes = [
  { path: "/", element: <HomePage /> },
  { path: "privacidade", element: <LegalPage /> },
  { path: "termos", element: <LegalPage /> },
  { path: "cookies", element: <LegalPage /> },
  { path: "precisao", element: <LegalPage /> },
  { path: "contato", element: <LegalPage /> },
  { path: "guias", element: <GuidesIndexPage /> },
  { path: "guias/:slug", element: <GuidePage /> },
];

export const appRoutes = [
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
];
