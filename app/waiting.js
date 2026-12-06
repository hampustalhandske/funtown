// The waiting page's one job: write the address the app is trying (the `url` in the page's query string) into the text.
const address = new URLSearchParams(location.search).get("url");
if (address) document.getElementById("address").textContent = address;
