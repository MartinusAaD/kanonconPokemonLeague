import "./App.module.css";
import { Suspense, useEffect } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";
import Navbar from "./components/Navbar/Navbar";
import Footer from "./components/Footer/Footer";
import { ProfileGate } from "./routes/RouteGuards";

function App() {
  const { pathname } = useLocation();
  const navType = useNavigationType();

  useEffect(() => {
    if (navType !== "POP") {
      window.scrollTo(0, 0);
    }
  }, [pathname, navType]);

  return (
    <>
      <header>
        <Navbar />
      </header>
      <main>
        {/* Lazily loaded pages render nothing for the moment they download */}
        <Suspense fallback={null}>
          <ProfileGate>
            <Outlet />
          </ProfileGate>
        </Suspense>
      </main>
      <footer>
        <Footer />
      </footer>
    </>
  );
}

export default App;
