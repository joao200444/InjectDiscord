/**
 * @name ShowAllMessageButtons
 * @author DoggyBootsy
 * @version 0.0.1
 * @description Always expands the message popover buttons
 */

/**
 * @typedef {import("./bdapi")} BdApi
 */

module.exports = ({name}) => {
	const {Webpack, Patcher, React, ReactUtils} = new BdApi(name);
	return {
		async start() {
			const [declarations, key] = Webpack.getWithKey(Webpack.Filters.byStrings("bookmark", "mark-unread"), {
				target: (await Webpack.waitForModule(Webpack.Filters.bySource("bookmark", "mark-unread"), {
					searchDefault: false,
					raw: true
				})).declarations
			});

			const MessagePopover = declarations[key];

			/** @type {string} */
			const str = MessagePopover.toString();

			let isExpanded;
			{
				const startLet = str.indexOf("let{") + 4;
				const endLet = str.indexOf("}", startLet);

				isExpanded = Object.fromEntries(str.slice(startLet, endLet).split(",").map(x => x.split(":", 2))).isExpanded;
			}

			const index = str.indexOf("CROSSPOSTED);return") + 13;

			if (!isExpanded) {
				throw new Error("Failed to find isExpanded key!");
			}

			const newFN = new Function(`__DECLARATIONS__`, `with (__DECLARATIONS__) return (${str.slice(0, index)}${isExpanded}=true;${str.slice(index)});`)(declarations);

			Patcher.instead(declarations, key, (that, args) => {
				return newFN.apply(that, args);
			});
		},
		stop() {
			Patcher.unpatchAll();
		}
	}
}
