# Job Profile Autofill

A Chrome Manifest V3 extension that keeps a reusable job-search profile in local extension storage, suggests answers for common application fields, and fills only fields the user reviews. It does not submit forms.

## Load in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this project folder.
4. Open the extension and add your profile details.
5. On a job application page, choose **Fill a page**, select **Scan this page**, review or edit the suggestions, then choose **Fill selected fields**.

The extension requests access to the active tab only when you use the scan action. Profile details are stored with `chrome.storage.local`; there is no account, sync service, or external request.

## Current field support

Contact information, links, recent work history, education, and saved custom answers can be used to suggest values. The scanner checks visible text, email, telephone, URL, date, and select controls; it suggests values only when it recognizes a field and has a non-empty profile answer. Checkboxes, radio buttons, password fields, uploads, and hidden fields are deliberately ignored. Always review the suggested values and confirm the application page accepted them correctly.
