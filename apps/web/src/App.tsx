import { Routes, Route } from "react-router-dom";
import UploadPage from "./pages/UploadPage.js";
import ReviewPage from "./pages/ReviewPage.js";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<UploadPage />} />
      <Route path="/revisar/:id" element={<ReviewPage />} />
    </Routes>
  );
}
