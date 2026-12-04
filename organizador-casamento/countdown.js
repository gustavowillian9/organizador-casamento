
(function () {

  "use strict";

  // ==========================================
  // CONFIGURACAO DO CASAMENTO
  // ==========================================

  const WEDDING_DATE = "2027-07-31";
  const WEDDING_TIME = "17:00:00";
  const TIMEZONE_OFFSET = "-04:00";

  const target = new Date(
    WEDDING_DATE + "T" +
    WEDDING_TIME + TIMEZONE_OFFSET
  );

  // ==========================================
  // ELEMENTOS DA CONTAGEM
  // ==========================================

  const elements = {
    days: document.getElementById("cdDays"),
    hours: document.getElementById("cdHours"),
    minutes: document.getElementById("cdMinutes"),
    seconds: document.getElementById("cdSeconds"),
    message: document.getElementById("cdMessage"),
    footer: document.getElementById("cdFooter")
  };

  // ==========================================
  // FORMATACAO
  // ==========================================

  function pad(number) {
    return String(number).padStart(2, "0");
  }

  function setValues(days, hours, minutes, seconds) {

    elements.days.textContent =
      String(days).padStart(3, "0");

    elements.hours.textContent = pad(hours);
    elements.minutes.textContent = pad(minutes);
    elements.seconds.textContent = pad(seconds);

  }

  // ==========================================
  // ATUALIZACAO AUTOMATICA
  // ==========================================

  function updateCountdown() {

    if (!elements.days) return;

    const now = new Date();

    const difference =
      target.getTime() - now.getTime();

    // Quando a contagem terminar.
    if (difference <= 0) {

      setValues(0, 0, 0, 0);

      elements.message.textContent =
        "Chegou o nosso grande dia! ❤️";

      elements.footer.textContent =
        "Que Deus abençoe esta união!";

      return;
    }

    // Conversao do tempo restante.
    const totalSeconds =
      Math.ceil(difference / 1000);

    const days = Math.floor(
      totalSeconds / 86400
    );

    const hours = Math.floor(
      (totalSeconds % 86400) / 3600
    );

    const minutes = Math.floor(
      (totalSeconds % 3600) / 60
    );

    const seconds =
      totalSeconds % 60;

    setValues(
      days,
      hours,
      minutes,
      seconds
    );

    elements.message.textContent =
      "Cada segundo nos aproxima do nosso grande dia ❤️";

    elements.footer.textContent =
      "Contagem regressiva para o nosso sim!";

  }

  // ==========================================
  // INICIALIZACAO
  // ==========================================

  if (!Number.isNaN(target.getTime())) {

    updateCountdown();

    setInterval(
      updateCountdown,
      1000
    );

    // Atualiza ao retornar para a pagina.
    document.addEventListener(
      "visibilitychange",
      function () {

        if (!document.hidden) {
          updateCountdown();
        }

      }
    );

  }

})();
