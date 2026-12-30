import { lazy } from "react";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Route,
} from "react-router-dom";
import App from "../App";
import Home from "../pages/Home/Home";
import Events from "../pages/Events/Events";
import EventSpecific from "../pages/EventSpecific/EventSpecific";
import Login from "../pages/Login/Login";
import PageNotFound from "../pages/PageNotFound/PageNotFound";
import ShortLinkRedirect from "../pages/ShortLinkRedirect/ShortLinkRedirect";
import {
  AdminRoutesGuard,
  CompleteProfileGuard,
  PrivateRoutesGuard,
  PublicRoutesGuard,
} from "./RouteGuards";

// Pages most visitors never open are downloaded only when they are visited
const Register = lazy(() => import("../pages/Register/Register"));
const CompleteProfile = lazy(() => import("../pages/CompleteProfile/CompleteProfile"));
const PlayersList = lazy(() => import("../pages/PlayersList/PlayersList"));
const MyProfile = lazy(() => import("../pages/MyProfile/MyProfile"));
const CreateEvent = lazy(() => import("../pages/CreateEvent/CreateEvent"));
const EditEvent = lazy(() => import("../pages/EditEvent/EditEvent"));
const EditPlayer = lazy(() => import("../pages/EditPlayer/EditPlayer"));
const AddPlayer = lazy(() => import("../pages/AddPlayer/AddPlayer"));
const Attendance = lazy(() => import("../pages/Attendance/Attendance"));
const DeckListSubmit = lazy(() => import("../pages/DeckListSubmit/DeckListSubmit"));
const MyDecklists = lazy(() => import("../pages/MyDecklists/MyDecklists"));
const DeckBuilder = lazy(() => import("../pages/DeckBuilder/DeckBuilder"));

export const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route path="/" element={<App />}>
        {/* Public Routes */}
        <Route index element={<Home />} />
        <Route path="/events" element={<Events />} />

        <Route path="/event" element={<EventSpecific />}>
          <Route path=":id" element={<EventSpecific />} />
        </Route>

        <Route
          path="/login"
          element={
            <PublicRoutesGuard>
              <Login />
            </PublicRoutesGuard>
          }
        />

        <Route
          path="/reset-password"
          element={
            <PublicRoutesGuard>
              <Login />
            </PublicRoutesGuard>
          }
        />

        <Route
          path="/register"
          element={
            <PublicRoutesGuard>
              <Register />
            </PublicRoutesGuard>
          }
        />

        {/* Second step of a Google sign-up */}
        <Route
          path="/complete-profile"
          element={
            <CompleteProfileGuard>
              <CompleteProfile />
            </CompleteProfileGuard>
          }
        />

        <Route path="/:slug" element={<ShortLinkRedirect />} />
        <Route path="*" element={<PageNotFound />} />

        {/* Event Creation/edit — Admin only */}
        <Route
          path="/events/create-event"
          element={
            <AdminRoutesGuard>
              <CreateEvent />
            </AdminRoutesGuard>
          }
        />
        <Route
          path="/events/edit-event/:id"
          element={
            <AdminRoutesGuard>
              <EditEvent />
            </AdminRoutesGuard>
          }
        />

        {/* Deck List Submit — Public (guests need access too) */}
        <Route
          path="/event/:eventId/deck-list-submit"
          element={<DeckListSubmit />}
        />
        <Route
          path="/event/:eventId/deck-list-submit/:playerId"
          element={<DeckListSubmit />}
        />

        {/* Attendance — Admin only */}
        <Route
          path="/event/:id/attendance"
          element={
            <AdminRoutesGuard>
              <Attendance />
            </AdminRoutesGuard>
          }
        />

        {/* Edit Player (in event context) — Admin only */}
        <Route
          path="/event/edit-player/:id"
          element={
            <AdminRoutesGuard>
              <EditPlayer />
            </AdminRoutesGuard>
          }
        />

        {/* Deck Builder & My Decklists — any logged-in user */}
        <Route
          path="/my-decklists"
          element={
            <PrivateRoutesGuard>
              <MyDecklists />
            </PrivateRoutesGuard>
          }
        />
        <Route
          path="/deck-builder/new"
          element={<DeckBuilder />}
        />
        <Route
          path="/deck-builder/:deckId"
          element={
            <PrivateRoutesGuard>
              <DeckBuilder />
            </PrivateRoutesGuard>
          }
        />

        {/* Profile — any logged-in user */}
        <Route
          path="/my-profile"
          element={
            <PrivateRoutesGuard>
              <MyProfile />
            </PrivateRoutesGuard>
          }
        >
          <Route path=":playerId" element={<MyProfile />} />
        </Route>

        {/* Player List — Admin only */}
        <Route
          path="/player-list"
          element={
            <AdminRoutesGuard>
              <PlayersList />
            </AdminRoutesGuard>
          }
        />

        {/* Add Player — Admin only */}
        <Route
          path="/add-player"
          element={
            <AdminRoutesGuard>
              <AddPlayer />
            </AdminRoutesGuard>
          }
        />

        {/* Edit Player — Admin only */}
        <Route
          path="/edit-player/:id"
          element={
            <AdminRoutesGuard>
              <EditPlayer />
            </AdminRoutesGuard>
          }
        />
      </Route>
    </>,
  ),
);
