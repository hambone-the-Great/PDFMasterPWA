
// Saves the local error log as a text file so the user can attach it to an email.
// Nothing is sent to any server.
async function SendErrorLog(ErrorLogJson) {

    try {
        let log;
        try { log = JSON.parse(ErrorLogJson); } catch (e) { log = { ErrorList: [] }; }

        let text = "PDF Master error log\r\n\r\n";
        for (const err of (log.ErrorList || [])) {
            text += (err.date || "") + "  " + (err.error || "") + "\r\n";
        }

        const blob = new Blob([text], { type: "text/plain" });
        PdfMaster.Save(blob, "PDF-Master-Error-Log.txt");
        alert("Your error log was downloaded as PDF-Master-Error-Log.txt.\nYou can attach it to an email to support.");
    }
    catch (error) {
        alert(error);
    }

}
