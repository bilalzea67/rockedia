const form = document.getElementById("contactForm");
const feedback = document.getElementById("formFeedback");
const year = document.getElementById("year");
const checkoutButtons = document.querySelectorAll(".checkout-btn");
const paymentFeedback = document.getElementById("paymentFeedback");
const paymentSuccessMessage = document.getElementById("paymentSuccessMessage");
const embeddedCheckoutWrap = document.getElementById("embeddedCheckoutWrap");
const topbar = document.querySelector(".topbar.site-nav");
const menuToggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");
const backToTopButton = document.getElementById("backToTop");

let stripeClientPromise = null;
let embeddedCheckoutInstance = null;

function showPaymentSuccessMessage() {
  if (!paymentSuccessMessage) {
    return;
  }

  paymentSuccessMessage.innerHTML =
    "<strong>Merci pour votre commande.</strong><br>Nous vous contacterons sous 24h pour lancer votre projet.<br>Si besoin, vous pouvez aussi nous joindre au 07 69 56 17 70 ou à rockediafr@gmail.com.";
  paymentSuccessMessage.classList.add("visible");
}

if (year) {
  year.textContent = new Date().getFullYear();
}

if (menuToggle && topbar && nav) {
  const closeMenu = () => {
    topbar.classList.remove("nav-open");
    menuToggle.setAttribute("aria-expanded", "false");
  };

  menuToggle.addEventListener("click", () => {
    const isOpen = topbar.classList.toggle("nav-open");
    menuToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980) {
      closeMenu();
    }
  });
}

if (form && feedback) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const data = new FormData(form);
    const name = data.get("name")?.toString().trim();
    const email = data.get("email")?.toString().trim();
    const service = data.get("service")?.toString().trim();
    const message = data.get("message")?.toString().trim();

    if (!name || !email || !service || !message) {
      feedback.textContent = "Merci de compléter tous les champs.";
      return;
    }

    const subject = encodeURIComponent(`Nouveau prospect: ${service}`);
    const body = encodeURIComponent(
      `Bonjour Rockedia,%0D%0A%0D%0ANom: ${name}%0D%0AEmail: ${email}%0D%0AService: ${service}%0D%0A%0D%0AMessage:%0D%0A${message}`
    );

    feedback.textContent = "Ouverture de votre client email...";
    window.location.href = `mailto:rockediafr@gmail.com?subject=${subject}&body=${body}`;
    form.reset();
  });
}

async function getStripeClient() {
  if (stripeClientPromise) {
    return stripeClientPromise;
  }

  stripeClientPromise = (async () => {
    const configResponse = await fetch("/api/stripe-config");
    if (!configResponse.ok) {
      throw new Error("Configuration Stripe indisponible.");
    }

    const config = await configResponse.json();
    if (!config.publishableKey || !window.Stripe) {
      throw new Error("Stripe non initialisé.");
    }

    return window.Stripe(config.publishableKey);
  })();

  return stripeClientPromise;
}

checkoutButtons.forEach((button) => {
  button.addEventListener("click", async () => {
    const offer = button.dataset.offer;
    if (!offer) {
      return;
    }

    if (window.location.protocol === "file:") {
      if (paymentFeedback) {
        paymentFeedback.textContent =
          "Paiement indisponible en ouverture directe. Lancez le site via http://localhost:4242 (npm run dev).";
      }
      return;
    }

    if (paymentFeedback) {
      paymentFeedback.textContent = "Chargement du paiement sécurisé...";
    }
    if (paymentSuccessMessage) {
      paymentSuccessMessage.classList.remove("visible");
      paymentSuccessMessage.innerHTML = "";
    }

    try {
      if (embeddedCheckoutWrap) {
        embeddedCheckoutWrap.classList.add("visible");
      }

      const stripe = await getStripeClient();
      const checkoutContainer = document.getElementById("embedded-checkout");
      if (!checkoutContainer) {
        throw new Error("Conteneur Stripe introuvable.");
      }

      if (embeddedCheckoutInstance) {
        if (typeof embeddedCheckoutInstance.destroy === "function") {
          embeddedCheckoutInstance.destroy();
        } else if (typeof embeddedCheckoutInstance.unmount === "function") {
          embeddedCheckoutInstance.unmount();
        }
        embeddedCheckoutInstance = null;
      }

      checkoutContainer.innerHTML = "";

      const embeddedCheckout = await stripe.initEmbeddedCheckout({
        fetchClientSecret: async () => {
          const checkoutResponse = await fetch("/api/create-checkout-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ offer }),
          });

          if (!checkoutResponse.ok) {
            const errorPayload = await checkoutResponse.json().catch(() => ({}));
            const errorMessage =
              typeof errorPayload.error === "string"
                ? errorPayload.error
                : "Impossible de créer la session de paiement.";
            throw new Error(errorMessage);
          }

          const { clientSecret } = await checkoutResponse.json();
          if (!clientSecret) {
            throw new Error("Client secret Stripe invalide.");
          }

          return clientSecret;
        },
        onComplete: () => {
          if (paymentFeedback) {
            paymentFeedback.textContent = "Paiement validé. Merci pour votre commande.";
          }
          showPaymentSuccessMessage();
        },
      });

      embeddedCheckout.mount("#embedded-checkout");
      embeddedCheckoutInstance = embeddedCheckout;

      if (paymentFeedback) {
        paymentFeedback.textContent = "Paiement prêt. Finalisez votre commande ci-dessous.";
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erreur Stripe.";
      if (paymentFeedback) {
        paymentFeedback.textContent = message;
      }
    }
  });
});

const paymentStatus = new URLSearchParams(window.location.search).get("payment");
const paymentSessionId = new URLSearchParams(window.location.search).get("session_id");
if (paymentFeedback && paymentStatus === "success") {
  paymentFeedback.textContent = "Paiement validé. Merci pour votre commande.";
  showPaymentSuccessMessage();
}

if (paymentFeedback && paymentStatus === "cancel") {
  paymentFeedback.textContent = "Paiement annulé. Vous pouvez réessayer à tout moment.";
}

async function syncPaymentStatusFromSession() {
  if (!paymentSessionId) {
    return;
  }

  try {
    const response = await fetch(`/api/checkout-session-status?session_id=${encodeURIComponent(paymentSessionId)}`);
    if (!response.ok) {
      return;
    }

    const status = await response.json();
    if (status.status === "complete" || status.paymentStatus === "paid") {
      if (paymentFeedback) {
        paymentFeedback.textContent = "Paiement validé. Merci pour votre commande.";
      }
      showPaymentSuccessMessage();
    }
  } catch (error) {
    // Ignore status sync errors, UI already handled elsewhere.
  }
}

syncPaymentStatusFromSession();

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
      }
    });
  },
  { threshold: 0.15 }
);

document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));

if (backToTopButton) {
  const toggleBackToTop = () => {
    if (window.scrollY > 450) {
      backToTopButton.classList.add("visible");
    } else {
      backToTopButton.classList.remove("visible");
    }
  };

  window.addEventListener("scroll", toggleBackToTop, { passive: true });
  toggleBackToTop();

  backToTopButton.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
