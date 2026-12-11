import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { resolveShortLink } from "../../services/events";
import PageNotFound from "../PageNotFound/PageNotFound";

export default function ShortLinkRedirect() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const resolve = async () => {
      if (!slug) {
        setNotFound(true);
        return;
      }
      const eventId = await resolveShortLink(slug);
      if (eventId) {
        navigate(`/event/${eventId}`, { replace: true });
      } else {
        setNotFound(true);
      }
    };
    resolve();
  }, [slug, navigate]);

  if (notFound) return <PageNotFound />;
  return null;
}
