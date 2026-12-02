// Common, varied given names and surnames. Combined at random; no real-player targeting.
const words = (s: string): string[] => s.trim().split(/\s+/);

const WOMEN = words(`
Abigail Ada Adaeze Addison Adriana Aisha Alana Alexa Alexandra Alice Alicia Alina Alison Allison Alma Alyssa Amaya Amber Amelia Amina
Amira Amy Ana Anaya Andrea Angela Angelica Anika Anita Ann Anna Annie April Ariana Ariel Ashley Asia Aubrey Audrey Ava
Avery Ayana Bailey Beatriz Bella Bianca Blair Brenda Brianna Bridget Brittany Brooke Caitlin Camila Camille Carla Carmen Carolina Caroline Casey
Cassandra Catherine Cecilia Celeste Chanel Charlotte Chelsea Chiara Chloe Ciara Claire Clara Claudia Courtney Crystal Dakota Dana Daniela Danielle Daphne
Deborah Delaney Denise Destiny Diana Dominique Ebony Eden Elena Eliana Elise Eliza Ella Ellie Eloise Emily Emma Erica Erin Esther
Eva Evelyn Faith Fatima Felicia Fiona Frances Gabriela Gabrielle Gemma Genesis Georgia Gianna Gloria Grace Gwen Hailey Hana Hannah Harper
Hazel Heather Heidi Helen Hope Imani Ingrid Irene Iris Isabel Isabella Ivy Jacqueline Jada Jade Jamie Jana Janelle Jasmine Jenna
Jennifer Jessica Jillian Joanna Jocelyn Jordan Josephine Joy Julia Juliana June Kaia Kara Karen Karina Kate Katherine Kayla Keira Kelly
Kendall Kennedy Keisha Kiara Kimberly Kira Laila Lana Lara Laura Lauren Layla Leah Leila Lena Lila Lillian Lily Linda Lindsay
Lisa Liv Lola Lorena Lucia Lucy Luna Lydia Mackenzie Madeline Madison Maggie Maia Makayla Malia Mara Margaret Maria Mariana Marisol
Marissa Maya Megan Melanie Melissa Mia Michelle Mila Miranda Molly Monica Morgan Nadia Naomi Natalia Natalie Nia Nicole Nina Noelle
Nora Olivia Paige Paloma Pamela Paris Patricia Paula Payton Penelope Phoebe Piper Priya Quinn Rachel Raquel Reagan Rebecca Regina Renee
Riley Rita Rosa Rose Ruby Ruth Sabrina Sadie Samantha Sara Sasha Savannah Selena Serena Shannon Sharon Shayla Sienna Simone Sofia
Sonia Stella Stephanie Summer Sydney Tamara Tanya Tara Taylor Teresa Tessa Tiana Tiffany Valentina Valeria Vanessa Vera Veronica Victoria
Violet Vivian Whitney Willa Xiomara Yara Yasmin Yolanda Zara Zoe Zuri Adele Agnes Beverly Carys Daria Dina Elsa Freya Greta
`);

const MEN = words(`
Aaron Abdul Adam Adrian Ahmed Aidan Alan Albert Alejandro Alex Alexander Ali Alonzo Amari Andre Andres Andrew Angel Anthony Antonio
Ari Armando Arthur Asher Austin Avery Barrett Ben Benjamin Blake Bobby Brady Brandon Brendan Brian Brock Bruce Bryce Caleb Calvin
Camden Cameron Carl Carlos Carson Carter Casey Cedric Cesar Chad Chance Charles Chase Chris Christian Clarence Clay Clayton Cody Colby
Cole Colin Connor Corey Craig Curtis Dale Damian Damon Dan Daniel Dante Darius Darnell Darren David Dean Deandre Demetrius Dennis
Derek Desmond Devin Devon Diego Dimitri Dominic Donovan Douglas Drew Duane Dwayne Dylan Eddie Edgar Eduardo Edward Eli Elijah Elliot
Emmanuel Enrique Eric Ernest Ethan Evan Everett Felix Fernando Finn Frank Franklin Gabriel Garrett Gary Gavin George Gerald Gilbert Grant
Grayson Greg Hakeem Harold Harrison Hassan Hector Henry Hugo Hunter Ian Ibrahim Isaac Isaiah Ivan Jack Jackson Jacob Jaden Jake
Jalen Jamal James Jamie Jared Jason Javier Jay Jayden Jeffrey Jeremiah Jeremy Jerome Jesse Jesus Joel Johnny Jonah Jonathan Jordan
Jorge Jose Joseph Joshua Josiah Juan Julian Julius Justin Kai Kaleb Kareem Keith Kelvin Kendall Kendrick Kenji Kenneth Kevin Khalil
Kieran Kofi Kurt Kyle Lamar Lance Landon Lawrence Leon Leonard Levi Liam Logan Lorenzo Louis Lucas Luis Luke Malcolm Manuel
Marco Marcus Mario Mark Marquis Martin Mason Mateo Matthew Maurice Max Micah Michael Miguel Miles Mitchell Mohammed Nathan Nathaniel Neil
Nelson Nicholas Noah Nolan Oliver Omar Orlando Oscar Owen Pablo Parker Patrick Paul Pedro Peter Phillip Preston Quentin Rafael Ramon
Raul Ray Reggie Reid Ricardo Richard Riley Robert Roberto Rodney Roman Ronald Ross Russell Ryan Samuel Santiago Scott Sean Sebastian
Sergio Seth Shane Shawn Simon Solomon Spencer Stanley Stephen Steven Sterling Tanner Terrance Theo Thomas Timothy Tobias Todd Tomas Travis
Trent Trevor Tristan Troy Tyler Tyrone Victor Vincent Wade Walter Warren Wayne Wesley Will William Wyatt Xavier Yusuf Zach Zane
Abel Ambrose Bennett Boris Cyrus Dashiell Emeka Felipe Hamza Idris Jasper Kwame Matteo Nikolai Rohan Silas Tariq Wendell
`);

export const FIRST_NAMES: { woman: readonly string[]; man: readonly string[] } = { woman: WOMEN, man: MEN };

export const LAST_NAMES: readonly string[] = words(`
Abbott Acosta Adams Adeyemi Aguilar Ahmed Alexander Ali Allen Alvarez Anderson Andrews Armstrong Arnold Ashby Atkins Austin Avila Ayala Bailey
Baker Baldwin Ball Banks Barber Barker Barnes Barrett Barton Bates Beck Becker Bell Bennett Benson Berry Bishop Black Blair Blake
Bowen Bowman Boyd Bradley Brady Brennan Brewer Briggs Brock Brooks Brown Bryant Buchanan Burke Burns Burton Bush Butler Byrd Cabrera
Calderon Caldwell Campbell Cannon Carlson Carpenter Carr Carroll Carter Castillo Castro Chambers Chan Chandler Chang Chapman Chavez Chen Choi Clark
Clarke Cline Cobb Cochran Cohen Cole Coleman Collins Conner Conway Cook Cooper Cortez Costa Cox Craig Crawford Cross Cruz Cunningham
Curtis Daniels Davidson Davis Dawson Day Dean Delgado Diaz Dixon Dominguez Douglas Doyle Drake Duncan Dunn Durant Edwards Ellis Emerson
Estrada Evans Farmer Ferguson Fernandez Fields Figueroa Finch Fischer Fisher Fleming Fletcher Flores Flynn Ford Foster Fowler Fox Francis Franklin
Fraser Freeman Fuller Gallagher Garcia Gardner Garner Garrett Garza Gibbs Gibson Gilbert Gill Gomez Gonzalez Goodwin Gordon Graham Grant Graves
Gray Green Greene Gregory Griffin Gross Guerrero Gutierrez Hale Hall Hamilton Hammond Hampton Hansen Hardy Harmon Harper Harris Hart Harvey
Hawkins Hayes Henderson Hendricks Henry Hernandez Herrera Hicks Higgins Hill Hines Hoffman Holland Holmes Holt Hopkins Horton Howard Howell Hudson
Hughes Hunt Hunter Ibarra Ingram Jackson Jacobs James Jenkins Jennings Jensen Jimenez Johnson Johnston Jones Jordan Joseph Kane Kaufman Keller
Kelley Kennedy Kerr Khan Kim King Kirby Klein Knight Koch Kramer Lambert Lane Lang Lawrence Lawson Lee Leonard Lewis Lin
Lindsey Little Lloyd Logan Long Lopez Love Lowe Lucas Luna Lynch Lyons Mack Maddox Malone Mann Manning Marsh Marshall Martin
Martinez Mason Mathews Maxwell May Mayer McBride McCarthy McCoy McDaniel McDonald McGee McKenzie McLean Medina Mejia Mendez Mendoza Meyer Miles
Miller Mills Mitchell Molina Montgomery Moody Moore Morales Moran Morgan Morris Morrison Morton Moss Mullins Murphy Murray Myers Nash Navarro
Neal Nelson Newman Nguyen Nichols Nixon Noble Norman Norris Novak Nunez Obi Ochoa Okafor Oliver Olsen Ortega Ortiz Osei Owens
Pace Padilla Palmer Park Parker Parsons Patel Patterson Patton Payne Pearson Pena Perez Perkins Perry Peters Peterson Phelps Phillips Pierce
Pittman Pope Porter Powell Powers Pratt Preston Price Quinn Ramirez Ramos Randall Ray Reed Reese Reeves Reid Reyes Reynolds Rhodes
Rice Richards Richardson Riley Rios Rivera Roberts Robertson Robinson Rodgers Rodriguez Rogers Romero Rose Ross Rowe Ruiz Russell Ryan Salazar
Sanchez Sanders Santiago Santos Saunders Schmidt Schneider Schultz Scott Sexton Shah Shaw Shelton Shepherd Sherman Silva Simmons Simpson Sims Singh
Sloan Small Smith Snyder Solis Soto Sparks Spencer Stanley Steele Stephens Stevens Stewart Stone Strickland Sullivan Sutton Swanson Tanaka Tate
Taylor Terry Thomas Thompson Thornton Todd Torres Townsend Tran Tucker Turner Tyler Underwood Valdez Vance Vargas Vasquez Vaughn Vega Wade
Wagner Walker Wallace Walsh Walters Wang Ward Warner Warren Washington Watkins Watson Weaver Webb Weber Welch Wells West Wheeler Whitaker
White Whitney Wiggins Wilcox Wilkins Williams Williamson Willis Wilson Wolfe Wong Wood Woods Wright Wu Yamamoto Yang Yates York Young
Zamora Zhang Zimmerman Achebe Bianchi Castellano Dalton Eriksen Fontaine Galloway Haddad Iverson Juarez Kowalski Lindqvist Mbeki Nakamura Okonkwo Petrov Quintero
Rasmussen Sato Takahashi Ueda Varga Whitfield Xu Yilmaz Zeller Abernathy Blackwood Corbin Delacroix Ellison Fairbanks Gentry Hollis Ivers Kingsley
`);

// Fictional colleges: invented place names combined with a school form.
const PLACES = words(`
Northern-Plains Cedar-Valley Marlow Ashford Brightwater Redstone Pinecrest Kessler Harrowgate Lakemont Silver-Ridge Eastvale Westbrook Granite-Falls Rowan Copper-Hills
Stonebridge Elmhurst Fairhaven Blue-Mesa High-Desert Coastal-Bend Riverbend Delmont Glenwood Haverford Larkspur Millbrook Northshore Oakmont Prairie-View Quarry
Saltmarsh Thornbury Upland Valemont Wexford Yellow-Pine Southern-Lakes Iron-Range
`).map(p => p.replace(/-/g, ' '));
const FORMS = ['State', 'University', 'College', 'Tech'] as const;
export const COLLEGES: readonly string[] = PLACES.flatMap(p => FORMS.map(f => f === 'University' ? `University of ${p}` : `${p} ${f}`)).slice(0, 160);
