const search = async () => {    
    try {
        const response2 = await fetch('https://ko.wikipedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url&format=json&titles=%ED%8C%8C%EC%9D%BC:Seoul%20Metropolitan%20Office%20of%20Education%20Logo%20(horizontal).svg|%ED%8C%8C%EC%9D%BC:Seoul%20Metropolitan%20Office%20of%20Education%20Symbol.svg');
        const data2 = await response2.json();
        console.log("ko wiki image urls:", JSON.stringify(data2.query.pages));
    } catch (e) {
        console.error(e);
    }
};

search();
